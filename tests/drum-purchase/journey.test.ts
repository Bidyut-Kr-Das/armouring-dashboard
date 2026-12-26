import { describe, expect, test } from "vitest";

// The whole journey of one requisition (the guide's acceptance check, 23-Dec-26) needs a Postgres of its own with the
// migrations applied: it empties the dp_ tables, so it only ever runs on this computer's.
//   DRUM_TEST_DATABASE_URL=postgresql://...@127.0.0.1:5432/x npx vitest run tests/drum-purchase/journey
const URL_ = process.env.DRUM_TEST_DATABASE_URL ?? "";
const local = /@(localhost|127\.0\.0\.1)[:/]/.test(URL_);
if (local) process.env.DATABASE_URL = URL_;

describe.skipIf(!local)("drum purchase journey: need, order, PO, receipt, closed", { timeout: 120_000 }, async () => {
  if (!local) return;
  const { db } = await import("../../lib/db.ts");
  const W = await import("../../lib/drum-purchase/orders-write.ts");
  const L = await import("../../lib/drum-purchase/orders-load.ts");
  const { loadBoard, requisitionRows } = await import("../../lib/drum-purchase/data.ts");
  const { plantToday } = await import("../../lib/club/load.ts");
  const { addDays } = await import("../../lib/cards/calendar.ts");

  const today = plantToday();
  const date = (d: string) => new Date(`${d}T00:00:00Z`);
  const F = "SP0700999";
  const BY = "nilanjana@test";
  const stage = async (reqNo: number) => (await requisitionRows("kgp")).find((r) => r.reqNo === reqNo)!;
  const toOrder = async (reqNo: number) => (await L.loadToOrder()).rows.find((r) => r.reqNo === reqNo);
  const ok = <T extends object>(r: T | { error: string }) => {
    if ("error" in r) throw new Error(r.error);
    return r;
  };

  test("set up: one flange, two vendors, requisition 492 approved in the sheet", async () => {
    await db.$executeRawUnsafe(`TRUNCATE dp_receipts, dp_order_reqs, dp_order_lines, dp_orders, dp_vendor_rates, dp_vendor_rules, dp_vendors, dp_requisitions, dp_grn_lines, dp_po_lines, dp_stock, dp_drum_bom, dp_changes, dp_items RESTART IDENTITY CASCADE`);
    await db.dpItem.create({ data: { code: F, name: "WOODEN FLANGE-48 X 2.25 X C18", kind: "flange", unit: "NO", dia: 48, thick: 2.25, c: 18 } });
    await db.dpVendor.createMany({ data: [{ name: "Vendor A", supplierCode: "S001" }, { name: "Vendor B" }] });
    await db.dpVendorRule.createMany({ data: [{ vendor: "Vendor A", itemGroup: "flange", plant: "kgp", priority: 1 }, { vendor: "Vendor B", itemGroup: "flange", plant: "kgp", priority: 2 }] });
    await db.dpRequisition.create({ data: { reqNo: 492, date: date(today), requester: "RONY PACHAL", plant: "kgp", itemText: "WOODEN FLANGE 48 X 2.25 C18", itemCode: F, qty: 500, approval: "APPROVED", source: "sheet", needBy: date(addDays(today, 3)) } });
    // The CHECK of 12-Dec-26 refused this row: no system indent could be saved.
    await db.dpRequisition.create({ data: { reqNo: 493, requester: "System (drum plan)", plant: "kgp", itemText: "x", itemCode: F, qty: 1, source: "auto", approval: "CANCELLED" } });
  });

  test("1. it is in Orders to place, late (500 flanges take 27 days)", async () => {
    const r = (await toOrder(492))!;
    expect([r.urgency, r.toOrder, r.vendor, r.vendorNote]).toEqual(["Late", 500, "Vendor A", "default time"]);
    expect((await stage(492)).stage).toBe("To order");
  });

  let a = 0;
  let b = 0;
  test("2. 300 from one vendor and 200 from another: it leaves the list and is Ordered", async () => {
    const first = ok(await W.placeOrder(BY, { plant: "kgp", vendor: "Vendor A", promisedOn: addDays(today, 5), remark: "", reqs: [{ reqNo: 492, seen: 500 }], items: [{ itemCode: F, qty: 300, rate: 950 }] }));
    a = first.orderId;
    expect(first.poRequest).toContain("Vendor: Vendor A (S001)");
    expect(first.vendorMessage).toContain("1. WOODEN FLANGE-48 X 2.25 X C18 - 300 NO @ Rs 950");
    expect([(await toOrder(492))!.toOrder, (await stage(492)).stage]).toEqual([200, "Part ordered"]);
    // The second form still showed 500: refused, the requisition changed meanwhile.
    expect(await W.placeOrder(BY, { plant: "kgp", vendor: "Vendor B", promisedOn: "", remark: "", reqs: [{ reqNo: 492, seen: 500 }], items: [{ itemCode: F, qty: 500, rate: null }] })).toEqual({ error: expect.stringMatching(/changed since this form was opened/) });
    b = ok(await W.placeOrder(BY, { plant: "kgp", vendor: "Vendor B", promisedOn: "", remark: "", reqs: [{ reqNo: 492, seen: 200 }], items: [{ itemCode: F, qty: 200, rate: null }] })).orderId;
    expect(await toOrder(492)).toBeUndefined();
    expect((await stage(492)).stage).toBe("Ordered");
    expect((await L.loadOrderLines()).map((l) => [l.orderNo, l.status, l.ordered, l.rate])).toEqual([[`DO-${a}`, "PO awaited", 300, 950], [`DO-${b}`, "PO awaited", 200, null]]);
  });

  test("3. both PO numbers entered: PO raised; the ERP copy is checked", async () => {
    expect(await W.setPoNo("shruti@test", a, " pf26y-101 ")).toEqual({ warning: null });
    expect((await stage(492)).stage).toBe("Ordered"); // one order still has no PO
    expect(await W.setPoNo("shruti@test", b, "PF26Y-101")).toEqual({ warning: expect.stringMatching(/also on order DO-\d+ of Vendor A/) });
    expect(await W.setPoNo("shruti@test", b, "PF26Y-102")).toEqual({ warning: null });
    const r = await stage(492);
    expect([r.stage, r.poNo]).toEqual(["PO raised", "PF26Y-101, PF26Y-102"]);
    await db.dpPoLine.create({ data: { poNo: "PF26Y-101", itemCode: F, itemName: "FLANGE", ordered: 300, due: date(addDays(today, 5)), asOf: new Date() } });
    expect((await L.loadOrderLines()).map((l) => [l.status, l.erp])).toEqual([["Open", "Found"], ["Open", "Not in ERP copy yet"]]);
    // A requisition that is ordered cannot be cancelled by cancelling its order once material has come (below); a
    // promised date change keeps the old date in the log.
    expect(await W.setPromised(BY, a, addDays(today, 9))).toBeNull();
    expect((await db.dpChange.findFirst({ where: { tbl: "order", key: String(a), field: "promised date" } }))?.oldValue).toBe(addDays(today, 5));
  });

  test("4. an arrival of 300: Part received, balance 200; the board still counts all 500 as open (no GRN yet)", async () => {
    const line = (await L.loadOpenLines()).find((l) => l.orderId === a)!;
    expect(await W.addReceipt(BY, { lineId: line.lineId, qty: 300, arrivedOn: addDays(today, 1), invoiceNo: "", photoPath: null, note: "" })).toMatch(/future/);
    expect(await W.addReceipt(BY, { lineId: line.lineId, qty: 300, arrivedOn: today, invoiceNo: "INV-7", photoPath: null, note: "" })).toBeNull();
    const r = await stage(492);
    expect([r.stage, r.received, r.balance]).toEqual(["Part received", 300, 200]);
    expect((await loadBoard("kgp")).rows.find((x) => x.code === F)?.open).toBe(500);
    expect(await W.cancelOrder(BY, a, "wrong vendor")).toMatch(/has received material/);
  });

  test("5. the GRN syncs: received is still 300, not 600; the board's open balance falls as stock rises", async () => {
    await db.dpGrnLine.create({ data: { vrNo: "GR-1", slNo: "1", day: date(today), itemCode: F, qty: 300, poNo: "PF26Y-101" } });
    expect((await stage(492)).received).toBe(300); // not yet linked: the larger of the two, never the sum
    expect(await W.runAutoMatch()).toEqual({ matched: 1 });
    const r = await stage(492);
    expect([r.stage, r.received, r.balance]).toEqual(["Part received", 300, 200]);
    expect((await L.loadReceipts()).map((x) => [x.qty, x.grnNo, x.grnQty, x.difference])).toEqual([[300, "GR-1", 300, 0]]);
    expect((await loadBoard("kgp")).rows.find((x) => x.code === F)?.open).toBe(200);
    expect(await L.loadToCheck()).toEqual([]);
  });

  test("6. 200 more by GRN alone: Closed, and nothing is left open on the board", async () => {
    await db.dpGrnLine.create({ data: { vrNo: "GR-2", slNo: "1", day: date(today), itemCode: F, qty: 200, poNo: "PF26Y-102" } });
    const r = await stage(492);
    expect([r.stage, r.received, r.balance]).toEqual(["Closed", 500, 0]);
    expect((await loadBoard("kgp")).rows.find((x) => x.code === F)).toBeUndefined(); // no need on a card, nothing open
    expect((await L.loadOrderLines()).map((l) => l.status)).toEqual(["Received", "Received"]);
  });

  test("two people at the same moment: one requisition is ordered once, two requisitions get two numbers", async () => {
    const who = { email: "rony@test", name: "Rony Pachal" };
    const raise = () => W.raiseRequisition(who, { plant: "kgp", itemCode: F, qty: 100, needBy: addDays(today, 30), mcNo: "", reason: "extra drums for a rush order" });
    expect(await Promise.all([raise(), raise(), raise()])).toEqual([null, null, null]);
    const mine = await db.dpRequisition.findMany({ where: { source: "app" }, orderBy: { reqNo: "asc" } });
    expect(mine.map((r) => r.reqNo)).toEqual([494, 495, 496]);
    expect(await W.raiseRequisition(who, { plant: "kgp", itemCode: F, qty: 100, needBy: addDays(today, 30), mcNo: "", reason: " " })).toMatch(/reason/);
    expect((await stage(494)).stage).toBe("Awaiting approval");
    expect(await toOrder(494)).toBeUndefined(); // not approved: not to order
    await db.dpRequisition.update({ where: { reqNo: 494 }, data: { approval: "APPROVED", status: "PENDING" } });
    const order = () => W.placeOrder(BY, { plant: "kgp", vendor: "Vendor A", promisedOn: "", remark: "", reqs: [{ reqNo: 494, seen: 100 }], items: [{ itemCode: F, qty: 100, rate: 960 }] });
    const both = await Promise.all([order(), order()]);
    expect(both.filter((x) => "orderId" in x)).toHaveLength(1);
    expect(both.find((x) => "error" in x)).toEqual({ error: expect.stringMatching(/nothing left to order/) });
    await db.dpRequisition.update({ where: { reqNo: 495 }, data: { approval: "APPROVED" } });
    expect((await toOrder(495))?.lastRate).toBe(960); // the latest order's rate of this item and plant
  });

  test("an order with nothing received can be cancelled: its requisition is to order again; a short close ends it", async () => {
    const o = (await db.dpOrder.findFirst({ where: { lines: { some: { reqs: { some: { reqNo: 494 } } } } } }))!;
    expect(await W.cancelOrder(BY, o.id, "")).toMatch(/reason/);
    expect(await W.cancelOrder(BY, o.id, "vendor cannot supply")).toBeNull();
    expect((await toOrder(494))?.toOrder).toBe(100);
    expect(await W.shortClose(BY, 494, "not needed any more")).toBeNull();
    expect([(await stage(494)).stage, await toOrder(494)]).toEqual(["Closed", undefined]);
  });
});

describe.skipIf(!local)("moving from the sheet to the app (guide section 8), on the database", { timeout: 120_000 }, async () => {
  if (!local) return;
  const { db } = await import("../../lib/db.ts");
  const C = await import("../../lib/drum-purchase/cutover-run.ts");
  const W = await import("../../lib/drum-purchase/orders-write.ts");
  const L = await import("../../lib/drum-purchase/orders-load.ts");
  const { parseRows } = await import("../../lib/drum-purchase/import.ts");
  const { requisitionRows } = await import("../../lib/drum-purchase/data.ts");
  const { loadDaily } = await import("../../lib/drum-purchase/daily-list.ts");
  const { loadOuter } = await import("../../lib/drum-purchase/outer.ts");
  const { plantToday } = await import("../../lib/club/load.ts");
  const { addDays } = await import("../../lib/cards/calendar.ts");

  const today = plantToday();
  const date = (d: string) => new Date(`${d}T00:00:00Z`);
  const F = "SP0700999";
  const O = "SP0500053";
  const head = ["For lock", "Date", "Req. No"];
  const row = (no: number, item: string, qty: number, del: number | "", status: string, plant = "KHARAGPUR") => ["D", "18.12.2026", String(no), "A REQUESTER", "", item, String(qty), "", plant, "", "", del, "", "", status, "", "APPROVED"];
  // The sheet on the cutover evening: 473 ordered and part delivered, its own 477 (closed), 492 not ordered, and 477 used a second time.
  const rows = parseRows([head, row(473, "WOODEN FLANGE 48*2.25*C18", 150, 110, "PENDING"), row(477, "WOODEN FLANGE 48*2.25*C18", 100, 100, "CLOSED"), row(492, "WOODEN FLANGE 48*2.25*C18", 500, "", ""), row(477, 'OUTER LEGGING 33" X 22 MM HARD', 1000, "", "", "POLYPARK")]);
  const counts = async () => [await db.dpRequisition.count(), await db.dpOrder.count()];

  test("set up: the app holds 473 from the first import, and 477 is a system indent", async () => {
    await db.$executeRawUnsafe(`TRUNCATE dp_receipts, dp_order_reqs, dp_order_lines, dp_orders, dp_vendor_rates, dp_vendor_rules, dp_vendors, dp_requisitions, dp_grn_lines, dp_po_lines, dp_stock, dp_drum_bom, dp_order_drums, dp_changes, dp_items, sales_contract_lines RESTART IDENTITY CASCADE`);
    await db.dpItem.createMany({ data: [{ code: F, name: "WOODEN FLANGE-48 X 2.25 X C18", kind: "flange", unit: "NO", dia: 48, thick: 2.25, c: 18 }, { code: O, name: 'OUTER LEGGING 33" X 22 MM HARD', kind: "outer_batten", unit: "CFT" }] });
    await db.dpVendor.create({ data: { name: "Vendor A" } });
    await db.dpRequisition.createMany({
      data: [
        { reqNo: 473, date: date("2026-12-12"), requester: "A REQUESTER", plant: "kgp", itemText: "WOODEN FLANGE 48*2.25*C18", itemCode: F, qty: 150, approval: "APPROVED", source: "sheet" },
        { reqNo: 477, requester: "System (drum plan)", plant: "kgp", itemText: "WOODEN FLANGE-48 X 2.25 X C18", itemCode: F, qty: 163, source: "auto" },
      ],
    });
  });

  test("the dry run lists what would happen and writes nothing", async () => {
    const before = await counts();
    const { plan, migrated } = await C.cutoverDryRun(db, rows);
    expect(migrated).toBe(true);
    expect(plan.create.map((c) => [c.reqNo, c.sheetRef, c.itemCode])).toEqual([[493, "477 (row 3)", F], [492, null, F], [494, "477 (row 5)", O]]);
    expect(plan.update).toEqual([{ reqNo: 473, row: 2, set: { delivered: 110, status: "PENDING" }, was: { delivered: 0, status: null } }]);
    expect(plan.opening).toEqual([{ reqNo: 473, plant: "kgp", itemCode: F, qty: 40 }]);
    expect(await counts()).toEqual(before);
  });

  test("the cutover writes it: new requisitions with their sheet numbers kept, and an opening order for what was ordered already", async () => {
    await C.applyCutover(db, rows, { day: today, by: "cutover" });
    expect(await counts()).toEqual([5, 1]);
    const reqs = await requisitionRows("kgp");
    const at = (no: number) => reqs.find((r) => r.reqNo === no)!;
    expect([at(473).stage, at(473).received, at(473).ordered, at(473).balance]).toEqual(["Part received", 110, 40, 40]);
    expect([at(493).sheetNo, at(493).stage, at(492).stage, at(477).source]).toEqual(["477 (row 3)", "Closed", "To order", "auto"]);
    expect((await requisitionRows("dhulagori")).map((r) => [r.reqNo, r.sheetNo, r.itemCode])).toEqual([[494, "477 (row 5)", O]]);
    const o = (await db.dpOrder.findFirstOrThrow({ include: { lines: { include: { reqs: true } } } }))!;
    expect([o.vendor, o.source, o.poNo, o.receiptsAfter?.toISOString().slice(0, 10), o.lines[0].qty, o.lines[0].reqs[0].reqNo]).toEqual(["To fill", "opening", null, today, 40, 473]);
    // What is still to order: 492 only; 473 is on its opening order.
    expect((await L.loadToOrder()).rows.filter((r) => r.plant === "kgp").map((r) => [r.reqNo, r.toOrder])).toEqual([[492, 500]]);
  });

  test("run again, the cutover makes nothing twice", async () => {
    const again = await C.applyCutover(db, rows, { day: today, by: "cutover" });
    expect([again.create.length, again.update.length, again.orders]).toEqual([0, 0, 0]);
    expect(await counts()).toEqual([5, 1]);
  });

  test("the opening order's vendor is filled in on the order tracker, once; no new order can be placed with 'To fill'", async () => {
    const o = (await db.dpOrder.findFirstOrThrow())!;
    expect(await W.setOrderVendor("purchase@test", o.id, "Nobody")).toBe("Pick a vendor from the master.");
    expect(await W.setOrderVendor("purchase@test", o.id, "Vendor A")).toBeNull();
    expect(await W.setOrderVendor("purchase@test", o.id, "Vendor A")).toMatch(/is with Vendor A/);
    expect(await W.placeOrder("purchase@test", { plant: "kgp", vendor: "To fill", promisedOn: "", remark: "", reqs: [{ reqNo: 492, seen: 500 }], items: [{ itemCode: F, qty: 500, rate: null }] })).toEqual({ error: "Pick a vendor from the master." });
  });

  test("a GRN up to the cutover day is already in the sheet's delivered figure; a later one counts", async () => {
    const o = (await db.dpOrder.findFirstOrThrow())!;
    await W.setPoNo("po@test", o.id, "PF26Y-900");
    await db.dpGrnLine.createMany({ data: [{ vrNo: "G1", slNo: "1", day: date(today), itemCode: F, qty: 110, poNo: "PF26Y-900" }, { vrNo: "G2", slNo: "1", day: date(addDays(today, 1)), itemCode: F, qty: 40, poNo: "PF26Y-900" }] });
    const r = (await requisitionRows("kgp")).find((x) => x.reqNo === 473)!;
    expect([r.received, r.stage]).toEqual([150, "Closed"]);
  });

  test("the daily list has what waits: 492 not ordered, the system indent not approved", async () => {
    const d = await loadDaily(today);
    expect(d.notOrdered.map((r) => r.reqNo)).toContain(492);
    expect(d.notApproved.map((r) => r.reqNo)).toEqual([477]);
    expect(d.poAwaited).toEqual([]); // the opening order has its PO number now
  });

  test("the vendor details go in once; a look-alike of a vendor the app holds is left for a person", async () => {
    const tab = [["VENDORS", "Supplier code", "MAIL", "Number"], ["VENDOR A TIMBER", "PVA01", "", "9000000001"], ["PINE TIMBER AND WORKS", "PPI25", "pine@example.com", "9000000002"]];
    const p = await C.applyVendors(db, tab, "cutover");
    expect([p.add.map((v) => v.name), p.alike.map((a) => a.sheet.name)]).toEqual([["PINE TIMBER AND WORKS"], ["VENDOR A TIMBER"]]);
    expect(await db.dpVendor.findUnique({ where: { name: "PINE TIMBER AND WORKS" } })).toMatchObject({ supplierCode: "PPI25", phone: "9000000002", email: "pine@example.com", active: true });
    expect((await C.applyVendors(db, tab, "cutover")).add).toEqual([]);
  });

  test("outer leggings: an open contract item whose flag asks for them, provisional while no DI date is recorded; the CFT comes with the drum BOM", async () => {
    await db.salesContractLine.createMany({
      data: [
        { contractNo: "TC00Y-00003", slno: 1, itemCode: "FA9900001", itemName: "3C X 300 SQMM", party: "A CLIENT", um: "KM", qtyOrdered: 21, qtyOffered: 5, qtyInspected: 5, qtyDi: 5, qtyBilled: 1, pulledAt: new Date() },
        { contractNo: "TC00Y-00004", slno: 1, itemCode: "FA9900001", um: "KM", qtyOrdered: 10, qtyOffered: 0, qtyInspected: 0, qtyDi: 0, qtyBilled: 0, pulledAt: new Date() }, // not required: left out
        { contractNo: "TC00Y-00005", slno: 1, itemCode: "FA9900001", um: "KM", qtyOrdered: 4, qtyOffered: 4, qtyInspected: 4, qtyDi: 4, qtyBilled: 4, pulledAt: new Date() }, // all billed: left out
        { contractNo: "TC00Y-00006", slno: 2, itemCode: "FA9900001", um: "KM", qtyOrdered: 3, qtyOffered: 0, qtyInspected: 0, qtyDi: 0, qtyBilled: 0, pulledAt: new Date() }, // flag blank
      ],
    });
    await db.dpOrderDrum.createMany({
      data: [
        { key: "TC00Y-00003FA9900001", packLength: 500, drumCode: "MD9900068", drumName: "DRUM - 54 X 20 X 36 X 2.5", outerFlag: "HARD WOOD OL" },
        { key: "TC00Y-00004FA9900001", packLength: 500, drumCode: "MD9900068", outerFlag: "NOT REQUIRED" },
        { key: "TC00Y-00005FA9900001", packLength: 500, drumCode: "MD9900068", outerFlag: "HARD WOOD OL" },
        { key: "TC00Y-00006FA9900001", packLength: 1000, drumCode: "MD9900015", outerFlag: null },
      ],
    });
    const first = await loadOuter();
    expect(first.map((r) => [r.key, r.status, r.toDispatch, r.diInHand, r.drums, r.cft])).toEqual([
      ["TC00Y-00003FA9900001", "Provisional (no DI)", 20, 4, 40, null],
      ["TC00Y-00006FA9900001", "Not decided", 3, 0, 3, null],
    ]);
    await db.dpDrumBom.create({ data: { drumCode: "MD9900068", drumName: "DRUM - 54 X 20 X 36 X 2.5", itemCode: O, qtyPerDrum: 80, source: "test" } });
    expect((await loadOuter())[0].cft).toBe(3200);
  });
});

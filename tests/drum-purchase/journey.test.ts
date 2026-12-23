import { describe, expect, test } from "vitest";

// The whole journey of one requisition (the guide's acceptance check, 23-Dec-26) needs a Postgres of its own with the
// migrations applied: it empties the dp_ tables, so it only ever runs on this computer's.
//   DRUM_TEST_DATABASE_URL=postgresql://...@127.0.0.1:5432/x npx vitest run tests/drum-purchase/journey
const URL_ = process.env.DRUM_TEST_DATABASE_URL ?? "";
const local = /@(localhost|127\.0\.0\.1)[:/]/.test(URL_);
if (local) process.env.DATABASE_URL = URL_;

describe.skipIf(!local)("drum purchase journey: need, order, PO, receipt, closed", async () => {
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

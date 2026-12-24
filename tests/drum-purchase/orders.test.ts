import { describe, expect, it } from "vitest";
import { erpCheck, planOrder, poRequest, stageOf, suggestVendors, tolOf, urgencyOf, vendorMessage, type OrderReq, type ReqIn, type VendorRule } from "../../lib/drum-purchase/orders.ts";
import { autoMatch, receivedByLine, receivedByReq, toCheck, type RArrival, type RGrn, type RLine } from "../../lib/drum-purchase/receipts.ts";
import { netFlanges } from "../../lib/drum-purchase/netting.ts";
import { DEFAULT_SETTINGS } from "../../lib/drum-purchase/settings.ts";

const req = (o: Partial<ReqIn>): ReqIn => ({ qty: 500, delivered: 0, status: null, approval: "APPROVED", ordered: 0, withPo: 0, received: 0, tol: 0, ...o });

describe("stage of a requisition", () => {
  it("walks from approval to closed", () => {
    expect(stageOf(req({ approval: null }))).toBe("Awaiting approval");
    expect(stageOf(req({}))).toBe("To order");
    expect(stageOf(req({ ordered: 300 }))).toBe("Part ordered");
    expect(stageOf(req({ ordered: 500 }))).toBe("Ordered");
    expect(stageOf(req({ ordered: 500, withPo: 300 }))).toBe("Ordered"); // one of two orders still has no PO
    expect(stageOf(req({ ordered: 500, withPo: 500 }))).toBe("PO raised");
    expect(stageOf(req({ ordered: 500, withPo: 500, received: 300 }))).toBe("Part received");
    expect(stageOf(req({ ordered: 500, withPo: 500, received: 500 }))).toBe("Closed");
  });
  it("knows cancelled, closed by hand, the opening figure and the CFT tolerance", () => {
    expect(stageOf(req({ approval: "CANCELLED", ordered: 500 }))).toBe("Cancelled");
    expect(stageOf(req({ status: "CLOSED" }))).toBe("Closed");
    expect(stageOf(req({ delivered: 200, ordered: 300, withPo: 300 }))).toBe("Part received"); // opening orders
    expect(stageOf(req({ delivered: 200 }))).toBe("To order"); // 300 still to order
    const tol = tolOf("CFT", 500, DEFAULT_SETTINGS);
    expect(tol).toBe(5); // the larger of 1 CFT and 1 %
    expect(tolOf("CFT", 60, DEFAULT_SETTINGS)).toBe(1);
    expect(tolOf("NO", 500, DEFAULT_SETTINGS)).toBe(0);
    expect(stageOf(req({ ordered: 500, withPo: 500, received: 498.89, tol }))).toBe("Closed"); // 1.11 left on 500
  });
});

describe("orders to place", () => {
  it("ranks by the day the order must be placed", () => {
    expect([null, "2026-12-22", "2026-12-23", "2026-12-30", "2026-12-31"].map((d) => urgencyOf(d, "2026-12-23"))).toEqual(["No date", "Late", "Order today", "This week", "Later"]);
  });

  const rule = (vendor: string, o: Partial<VendorRule> = {}): VendorRule => ({ vendor, itemGroup: "flange", plant: "kgp", priority: 1, speed: null, leadDays: null, perQty: null, moq: null, moqUnit: null, note: null, ...o });
  const pick = (rules: VendorRule[], needBy: string | null, rate: Record<string, number> = {}) =>
    suggestVendors({ itemCode: "SP0700134", kind: "flange", plant: "kgp", qty: 100, needBy, today: "2026-12-01", rules, rate: (v) => rate[v] ?? null, settings: DEFAULT_SETTINGS });

  it("suggests the vendor that delivers in time, by priority, then the lowest confirmed rate", () => {
    const rules = [rule("Slow", { priority: 1, leadDays: 20 }), rule("Fast", { priority: 2, leadDays: 3 }), rule("Cheap", { priority: 2, leadDays: 3 }), rule("Other plant", { plant: "dhulagori" })];
    expect(pick(rules, "2026-12-10", { Cheap: 900, Fast: 950 }).map((p) => p.vendor)).toEqual(["Cheap", "Fast"]); // 20 + 2 grace is too late
    expect(pick(rules, null).map((p) => p.vendor)).toEqual(["Slow", "Cheap", "Fast"]);
    // None can deliver by the date: all are kept, none meets it (the row is late).
    expect(pick(rules, "2026-12-02").map((p) => [p.vendor, p.meets])).toEqual([["Slow", false], ["Cheap", false], ["Fast", false]]);
  });
  it("takes the rules of the item code before those of its group, and says when the default time is used", () => {
    const p = pick([rule("Group"), rule("Own", { itemGroup: "SP0700134", priority: 5 })], null);
    expect(p.map((x) => [x.vendor, x.defaultTime, x.lead])).toEqual([["Own", true, 7]]); // 5 days per 100 + 2 grace
  });

  const open = (reqNo: number, toOrder: number, o: Partial<OrderReq> = {}): OrderReq => ({ reqNo, itemCode: "F", toOrder, needBy: null, tol: 0, ...o });
  const seen = (rs: OrderReq[]) => new Map(rs.map((r) => [r.reqNo, r.toOrder]));

  it("splits a requisition between two vendors: 300, then 200", () => {
    const first = [open(492, 500)];
    expect(planOrder(first, seen(first), [{ itemCode: "F", qty: 300, rate: 950 }], "")).toEqual([{ itemCode: "F", qty: 300, rate: 950, reqs: [{ reqNo: 492, qty: 300 }], extra: 0 }]);
    const second = [open(492, 200)];
    expect(planOrder(second, seen(second), [{ itemCode: "F", qty: 200, rate: null }], "")).toEqual([{ itemCode: "F", qty: 200, rate: null, reqs: [{ reqNo: 492, qty: 200 }], extra: 0 }]);
  });
  it("puts two requisitions in one order, the earlier needed-by first", () => {
    const rs = [open(10, 100, { needBy: "2026-12-30" }), open(11, 100, { needBy: "2026-12-20" }), open(12, 50, { itemCode: "L" })];
    expect(planOrder(rs, seen(rs), [{ itemCode: "F", qty: 150, rate: 10 }, { itemCode: "L", qty: 50, rate: 20 }], "")).toEqual([
      { itemCode: "F", qty: 150, rate: 10, reqs: [{ reqNo: 11, qty: 100 }, { reqNo: 10, qty: 50 }], extra: 0 },
      { itemCode: "L", qty: 50, rate: 20, reqs: [{ reqNo: 12, qty: 50 }], extra: 0 },
    ]);
  });
  it("refuses the second person: the requisition changed, or has nothing left", () => {
    const form = new Map([[492, 500]]); // both forms showed 500
    expect(planOrder([open(492, 200)], form, [{ itemCode: "F", qty: 500, rate: null }], "minimum order")).toMatch(/Requisition 492 changed since this form was opened \(200 left/);
    expect(planOrder([open(492, 0)], form, [{ itemCode: "F", qty: 500, rate: null }], "")).toMatch(/nothing left to order/);
  });
  it("allows more than the requisitions need only with a remark; the extra stays on no requisition", () => {
    const rs = [open(7, 700, { itemCode: "L", tol: 7 })];
    expect(planOrder(rs, seen(rs), [{ itemCode: "L", qty: 900, rate: 1775 }], "")).toMatch(/200 more than the requisitions need/);
    expect(planOrder(rs, seen(rs), [{ itemCode: "L", qty: 900, rate: 1775 }], "Biswas minimum 900 CFT")).toEqual([{ itemCode: "L", qty: 900, rate: 1775, reqs: [{ reqNo: 7, qty: 700 }], extra: 200 }]);
    expect(planOrder(rs, seen(rs), [{ itemCode: "L", qty: 0, rate: null }], "")).toMatch(/more than 0/);
    expect(planOrder(rs, seen(rs), [{ itemCode: "X", qty: 5, rate: null }], "stock")).toBe("The order covers no requisition.");
  });

  it("checks an order line against the ERP copy of the PO", () => {
    const erp = [{ poNo: "PF26Y-1", itemCode: "F", ordered: 200 }, { poNo: "PF26Y-1", itemCode: "F", ordered: 100 }, { poNo: "PF26Y-1", itemCode: "G", ordered: 5 }];
    expect(erpCheck(null, "F", 300, 0, erp)).toBeNull();
    expect(erpCheck("PF26Y-1", "F", 300, 0, erp)).toBe("Found");
    expect(erpCheck("PF26Y-1", "F", 250, 0, erp)).toBe("Quantity differs");
    expect(erpCheck("PF26Y-1", "L", 10, 0, erp)).toBe("Item not on this PO");
    expect(erpCheck("PF26Y-9", "F", 300, 0, erp)).toBe("Not in ERP copy yet");
  });

  it("drafts the vendor message and the PO request; a blank rate is said, not left as a gap", () => {
    const o = { orderNo: "DO-12", vendor: "Jay Maa Kali", supplierCode: "S0042", plant: "kgp" as const, promisedOn: "2026-12-30", lines: [{ itemCode: "SP0700134", item: "WOODEN FLANGE 48 X 2.25 C18", qty: 300, unit: "NO", rate: 950 }, { itemCode: "SP0700135", item: "TS", qty: 10, unit: "PCS", rate: null }], reqNos: [492, 493] };
    expect(vendorMessage(o)).toBe(
      ["Laser Power & Infra Limited - drum material order", "Order ref: DO-12", "Deliver to: Kharagpur", "1. WOODEN FLANGE 48 X 2.25 C18 - 300 NO @ Rs 950", "2. TS - 10 PCS rate to be confirmed", "Delivery by: 30-Dec-26", "Please confirm quantity and delivery date. The PO will follow."].join("\n"),
    );
    const po = poRequest(o);
    expect(po).toContain("Vendor: Jay Maa Kali (S0042)");
    expect(po).toContain("1. SP0700134 WOODEN FLANGE 48 X 2.25 C18 - 300 NO @ Rs 950");
    expect(po).toContain("Requisition nos: 492, 493");
    expect(po.endsWith("Please enter the PO no. in Order tracker > PO awaited.")).toBe(true);
  });
});

const line = (lineId: number, o: Partial<RLine> = {}): RLine => ({ lineId, orderId: lineId, orderedOn: "2026-12-20", poNo: "PO-1", itemCode: "F", qty: 300, tol: 0, receiptsAfter: null, reqs: [{ reqNo: 492, qty: 300, needBy: null }], ...o });
const arrival = (id: number, lineId: number, qty: number, grn: string | null = null, arrivedOn = "2026-12-24"): RArrival => ({ id, lineId, qty, arrivedOn, grn });
const grn = (vrNo: string, qty: number, o: Partial<RGrn> = {}): RGrn => ({ vrNo, slNo: "1", day: "2026-12-25", itemCode: "F", qty, poNo: "PO-1", ...o });

describe("received quantity: the arrival entry and the ERP GRN are never added together", () => {
  it("an arrival then its GRN counts once; the board counts the GRN only", () => {
    const ls = [line(1)];
    expect(receivedByLine(ls, [arrival(1, 1, 300)], []).get(1)).toEqual({ grn: 0, provisional: 300, all: 300 });
    // The GRN comes with the sync and is linked: still 300, not 600.
    const link = autoMatch(ls, [arrival(1, 1, 300)], [grn("G1", 300)]);
    expect(link).toEqual([{ receiptId: 1, vrNo: "G1", slNo: "1" }]);
    expect(receivedByLine(ls, [arrival(1, 1, 300, "G1|1")], [grn("G1", 300)]).get(1)).toEqual({ grn: 300, provisional: 0, all: 300 });
    // Not yet linked (the quantities differ): the larger counts, never the sum.
    expect(receivedByLine(ls, [arrival(1, 1, 300)], [grn("G1", 290)]).get(1)).toEqual({ grn: 290, provisional: 10, all: 300 });
    // A matched arrival counts the GRN quantity, not what was typed.
    expect(receivedByLine(ls, [arrival(1, 1, 300, "G1|1")], [grn("G1", 290)]).get(1)).toEqual({ grn: 290, provisional: 0, all: 290 });
  });
  it("a GRN alone counts; two orders on one PO and item fill the oldest first", () => {
    const ls = [line(2, { orderedOn: "2026-12-21", qty: 200 }), line(1, { qty: 300 })];
    const got = receivedByLine(ls, [], [grn("G1", 350)]);
    expect([got.get(1)!.grn, got.get(2)!.grn]).toEqual([300, 50]);
    expect(receivedByLine([line(1)], [], [grn("G1", 100, { poNo: "PO-9" }), grn("G2", 100, { itemCode: "X" })]).get(1)!.all).toBe(0); // another PO, another item
  });
  it("an opening order ignores the GRNs up to its cutover day: they are in the sheet's delivered figure", () => {
    const ls = [line(1, { receiptsAfter: "2026-12-24" })];
    expect(receivedByLine(ls, [], [grn("OLD", 100, { day: "2026-12-24" }), grn("NEW", 80, { day: "2026-12-26" })]).get(1)!.grn).toBe(80);
  });
  it("shares a line's receipts over its requisitions by needed-by date, then number", () => {
    const ls = [line(1, { qty: 500, reqs: [{ reqNo: 20, qty: 200, needBy: "2026-12-30" }, { reqNo: 21, qty: 200, needBy: "2026-12-28" }] })]; // 100 extra on no requisition
    const by = receivedByReq(ls, receivedByLine(ls, [arrival(1, 1, 250)], [grn("G1", 100)]));
    expect([by.get(21), by.get(20)]).toEqual([{ grn: 100, all: 200 }, { grn: 0, all: 50 }]);
  });
  it("links only what is unambiguous", () => {
    const ls = [line(1, { tol: 5, qty: 900 })];
    expect(autoMatch(ls, [arrival(1, 1, 300)], [grn("G1", 304)])).toHaveLength(1); // within the tolerance
    expect(autoMatch(ls, [arrival(1, 1, 300)], [grn("G1", 320)])).toEqual([]); // differs
    expect(autoMatch(ls, [arrival(1, 1, 300), arrival(2, 1, 300)], [grn("G1", 300)])).toEqual([]); // two arrivals fit
    expect(autoMatch(ls, [arrival(1, 1, 300)], [grn("G1", 300), grn("G2", 300)])).toEqual([]); // two GRNs fit
    expect(autoMatch(ls, [arrival(1, 1, 300, "G1|1")], [grn("G1", 300), grn("G2", 300)])).toEqual([]); // already linked: G2 stands alone
  });
  it("lists what needs a person", () => {
    const ls = [line(1), line(2, { poNo: "PO-2", qty: 100 })];
    const o = { today: "2026-12-28", from: "2026-12-20", accepted: new Map<number, number>() };
    const rows = toCheck(ls, [arrival(1, 1, 300, null, "2026-12-24"), arrival(2, 2, 100, null, "2026-12-27")], [grn("G1", 290), grn("G9", 40, { poNo: "PO-9" }), grn("G0", 40, { poNo: "PO-8", day: "2026-12-01" })], o);
    expect(rows.map((r) => [r.reason, r.receiptId, r.grn?.vrNo ?? null, r.qty])).toEqual([
      ["Quantity differs", 1, "G1", -10],
      ["GRN without order", null, "G9", 40], // G0 is before the first order: a PO older than the app
    ]); // arrival 2 came yesterday: its GRN may still come
    expect(toCheck(ls, [arrival(2, 2, 100, null, "2026-12-25")], [], o).map((r) => r.reason)).toEqual(["Arrival without GRN"]);
    const over = toCheck(ls, [], [grn("G1", 320)], o);
    expect(over.map((r) => [r.reason, r.lineId, r.qty])).toEqual([["Excess received", 1, 20]]);
    expect(toCheck(ls, [], [grn("G1", 320)], { ...o, accepted: new Map([[1, 20]]) })).toEqual([]);
  });
});

describe("requirement board at GRN", () => {
  it("stock +100 and the requisition's balance -100 leaves what is still to arrange unchanged", () => {
    const board = (stock: number, balance: number) =>
      netFlanges("kgp", [{ code: "F", name: "FLANGE", stock: { kgp: stock, dhulagori: 0 } }], [{ plant: "kgp", flange: "F", drums: 300, perDrum: 2, readyBy: "2026-12-30", window: "card", ref: "P7-1" }], [{ reqNo: 492, plant: "kgp", flange: "F", balance }], { today: "2026-12-23", settings: DEFAULT_SETTINGS })[0];
    const before = board(0, 500); // need 600: 500 on requisition, 100 still to arrange
    const after = board(100, 400); // 100 of the requisition received by GRN: in stock, and off its balance
    expect([before.purchase, after.purchase]).toEqual([100, 100]);
    // Had the balance stayed 500 (the bug of 23-Dec-26), the same flanges would count twice and hide the shortage.
    expect(board(100, 500).purchase).toBe(0);
  });
});

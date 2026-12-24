// Guide of 23-Dec-26, section 8: moving from the sheet to the app. What the cutover does with each sheet row is worked
// out without writing (lib/drum-purchase/cutover.ts), so the dry run and the cutover itself cannot differ.
import { describe, expect, it } from "vitest";
import { cutoverPlan, parseVendors, vendorPlan, type AppReq } from "../../lib/drum-purchase/cutover.ts";
import { parseDate, parseRows, sheetDay } from "../../lib/drum-purchase/import.ts";

const head = ["For lock", "Date", "Req. No"];
/** A row of "Drum Requisition for delivery": B date, C no, D who, F item, G qty, I plant, J needed by, L delivered, O status, Q approval. */
const row = (no: number, item: string, qty: number, o: { date?: unknown; del?: number; status?: string; appr?: string; plant?: string; need?: unknown } = {}) => ["D", o.date ?? "18.12.2026", String(no), "A REQUESTER", "", item, String(qty), "", o.plant ?? "KHARAGPUR", o.need ?? "", "", o.del ?? "", "", "", o.status ?? "", "", o.appr ?? "APPROVED"];
const FLANGE = "WOODEN FLANGE 48*2.25*C18";
const app = (reqNo: number, x: Partial<AppReq> = {}): AppReq => ({ reqNo, source: "sheet", itemText: FLANGE, itemCode: "F48", qty: 100, delivered: 0, status: null, approval: "APPROVED", needBy: null, sheetRef: null, closedInApp: false, onOrder: false, ...x });
const rules = { match: (t: string) => (/FLANGE 48/.test(t) ? "F48" : /LEGGING/.test(t) ? "L33" : null), tol: (code: string | null) => (code === "L33" ? 1 : 0) };
const plan = (rows: unknown[][], held: AppReq[]) => cutoverPlan(parseRows([head, ...rows]), held, rules);

describe("reading the sheet's rows", () => {
  it("reads a date cell as the Sheets API gives it: a serial number, or the text typed", () => {
    expect(sheetDay(46031)).toEqual({ day: "2026-01-09", note: null });
    expect(sheetDay("46031").day).toBe("2026-01-09");
    expect(sheetDay("19.12.2026").day).toBe("2026-12-19");
    expect(sheetDay("330 CFT requirement").day).toBeNull();
  });
  it("does not take a day the month does not have for a date", () => {
    expect(parseDate("31.04.2026")).toEqual({ day: null, note: 'date "31.04.2026" not readable' });
    expect(parseDate("30.04.2026").day).toBe("2026-04-30");
  });
  it("keeps a number used twice as two rows, with their sheet rows; column J is the needed-by date only when it is a date", () => {
    const rows = parseRows([head, row(477, FLANGE, 100, { need: "14.12.2026", date: "14.12.2026" }), row(478, FLANGE, 5, { need: "330 CFT requirement" }), row(477, 'OUTER LEGGING 33" X 22 MM HARD', 1000, { plant: "POLYPARK" })]);
    expect(rows.map((r) => [r.row, r.reqNo, r.needBy, r.plant])).toEqual([[2, 477, "2026-12-14", "kgp"], [3, 478, null, "kgp"], [4, 477, null, "dhulagori"]]);
    expect(rows[1].notes).toContain('needed-by "330 CFT requirement" is not a date: left blank');
  });
  it("lists a needed-by date before the requisition's own date (09.01.2026 on a December request)", () => {
    expect(parseRows([head, row(454, FLANGE, 250, { date: "08.12.2026", need: "09.01.2026" })])[0].notes[0]).toMatch(/needed by 2026-01-09 is before the requisition's date 2026-12-08/);
  });
});

describe("the cutover's plan", () => {
  it("keeps a sheet number that is free in the app", () => {
    const p = plan([row(492, FLANGE, 500, { need: "19.12.2026" })], [app(476)]);
    expect(p.create).toMatchObject([{ reqNo: 492, sheetRef: null, itemCode: "F48", needBy: "2026-12-19" }]);
    expect(p.renumbered).toEqual([]);
  });
  it("gives the next free number to a row whose number is another request in the app, and keeps the sheet's number and row", () => {
    // 477 is a system indent in the app; the sheet has its own 477, and uses it twice.
    const p = plan([row(477, FLANGE, 100, { status: "CLOSED", del: 100 }), row(493, FLANGE, 500), row(477, 'OUTER LEGGING 33" X 22 MM HARD', 1000)], [app(476), app(477, { source: "auto", itemText: "WOODEN FLANGE-43", approval: null })]);
    expect(p.create.map((c) => [c.reqNo, c.sheetRef])).toEqual([[494, "477 (row 2)"], [493, null], [495, "477 (row 4)"]]);
    expect(p.renumbered[0]).toMatch(/Row 2: sheet no\. 477 is another request in the app: it becomes 494/);
    expect(p.renumbered[1]).toMatch(/Row 4: sheet no\. 477 is used twice in the sheet: it becomes 495/);
  });
  it("brings a requisition the app holds up to the sheet: delivered, status, and the item a legging's text now names", () => {
    const p = plan([row(473, FLANGE, 150, { del: 110, status: "PENDING" }), row(7, 'OUTER LEGGING 33" X 22 MM HARD', 300, { del: 300, status: "CLOSED" })], [app(473, { qty: 150 }), app(7, { itemText: 'OUTER LEGGING 33" X 22 MM HARD', itemCode: null, qty: 300, delivered: 300, status: "CLOSED" })]);
    expect(p.update).toEqual([
      { reqNo: 473, row: 2, set: { delivered: 110, status: "PENDING" }, was: { delivered: 0, status: null } },
      { reqNo: 7, row: 3, set: { itemCode: "L33" }, was: { itemCode: null } },
    ]);
    expect(p.create).toEqual([]);
  });
  it("makes an opening order for what is still to come of a requisition the sheet says is ordered (PENDING); none for one not ordered", () => {
    const p = plan([row(473, FLANGE, 150, { del: 110, status: "PENDING" }), row(492, FLANGE, 500), row(480, "INNER LEGGINGS 32 X 30 MM HARD", 300, { del: 299.4, status: "PENDING", plant: "POLY PARK" })], [app(473, { qty: 150 })]);
    // 0.6 CFT left on 300 is within the closing tolerance: nothing more will come, so no order.
    expect(p.opening).toEqual([{ reqNo: 473, plant: "kgp", itemCode: "F48", qty: 40 }]);
  });
  it("leaves a requisition already ordered or closed in the app as the app has it, and says so", () => {
    const p = plan([row(473, FLANGE, 150, { del: 110, status: "PENDING" }), row(474, FLANGE, 300, { del: 120, status: "PENDING" })], [app(473, { qty: 150, onOrder: true }), app(474, { qty: 300, status: "CLOSED", closedInApp: true })]);
    expect(p.update).toEqual([]);
    expect(p.opening).toEqual([]);
    expect(p.untouched.map((u) => u.slice(0, 44))).toEqual(["#473 (row 2): has an order in the app; the s", "#474 (row 3): was closed in the app; the she"]);
  });
  it("lists an open row whose item the item list does not name (43 X 3 X C13 is probably a typing error)", () => {
    const p = plan([row(491, "WOODEN FLANGE 43 X 3 X C13", 1600, { plant: "POLY PARK" })], []);
    expect(p.create[0]).toMatchObject({ reqNo: 491, itemCode: null });
    expect(p.unmatched).toEqual(['#491 (row 2): "WOODEN FLANGE 43 X 3 X C13", 1600 left']);
  });
  it("run again after the cutover, makes nothing twice", () => {
    const rows = [row(477, FLANGE, 100, { status: "PENDING", del: 60 }), row(477, 'OUTER LEGGING 33" X 22 MM HARD', 1000)];
    const first = plan(rows, [app(477, { source: "auto", itemText: "x" })]);
    expect(first.create.map((c) => c.reqNo)).toEqual([478, 479]);
    // What the app holds once the first run is written: the two rows under their new numbers, the first with its opening order.
    const after = [app(477, { source: "auto", itemText: "x" }), app(478, { delivered: 60, status: "PENDING", sheetRef: "477 (row 2)", onOrder: true }), app(479, { itemText: 'OUTER LEGGING 33" X 22 MM HARD', itemCode: "L33", qty: 1000, sheetRef: "477 (row 3)" })];
    const second = plan(rows, after);
    expect([second.create, second.update, second.opening, second.renumbered]).toEqual([[], [], [], []]);
  });
});

describe("the vendor tab", () => {
  const tab = [
    ["", "", "", "", "", "", "PP/KGP"],
    [],
    [],
    ["VENDORS", "Supplier code", "MAIL", "Number", "", "flanges", "", "40 DRUM UIC", 'WOODEN FLANGE-76 * 3"C 37"', "28*22"],
    ["", "", "", "", "", "", "HIGHEST- IN5YRS/LOWEST IN 5 YRS"],
    ["TEAK SAW MILL", "PTE01", "teak@example.com", "9000000011", "working", "rate not accepted", "", "", "K-20-4500", "350"],
    ["SAL TIMBER WORKS", "PSA02", "a town", "90000 00012", "MON"],
    ["Oak Power System", "POA03", "", "9000000013"],
    ["OAK POWER SYSTEM", "", "oak@example.com", "9000000014"],
  ];
  it("reads vendors with what is certainly a mail address and a number; rate cells are kept as written, not as rates", () => {
    const v = parseVendors(tab);
    expect(v.vendors).toEqual([
      { name: "TEAK SAW MILL", supplierCode: "PTE01", email: "teak@example.com", phone: "9000000011", row: 6 },
      { name: "SAL TIMBER WORKS", supplierCode: "PSA02", email: null, phone: "9000000012", row: 7 },
      { name: "OAK POWER SYSTEM", supplierCode: "POA03", email: "oak@example.com", phone: "9000000013", row: 8 }, // twice in the tab: one vendor, blanks filled from the second row
    ]);
    expect(v.rates).toEqual([{ vendor: "TEAK SAW MILL", item: 'WOODEN FLANGE-76 * 3"C 37"', cell: "K-20-4500" }, { vendor: "TEAK SAW MILL", item: "28*22", cell: "350" }]);
    expect(v.notes[0]).toBe('Row 7 SAL TIMBER WORKS: "a town" is not a mail address: left out');
    expect(v.notes[1]).toMatch(/OAK POWER SYSTEM is in the tab twice \(also row 8\).*the other number is 9000000014/);
  });
  it("adds new vendors, fills only blank details of known ones, and leaves a look-alike for a person (a short name and a longer one are kept separate)", () => {
    const { vendors } = parseVendors(tab);
    const p = vendorPlan(vendors, [{ name: "Teak", aliases: [], supplierCode: null, phone: null, email: null }, { name: "Teak Saw", aliases: [], supplierCode: null, phone: null, email: null }, { name: "Oak Power System", aliases: [], supplierCode: null, phone: "9000000000", email: null }]);
    expect(p.alike).toMatchObject([{ sheet: { name: "TEAK SAW MILL" }, app: ["Teak", "Teak Saw"] }]);
    expect(p.fill).toEqual([{ name: "Oak Power System", set: { supplierCode: "POA03", email: "oak@example.com" } }]); // the number typed in the app stays
    expect(p.add.map((v) => v.name)).toEqual(["SAL TIMBER WORKS"]);
  });
});

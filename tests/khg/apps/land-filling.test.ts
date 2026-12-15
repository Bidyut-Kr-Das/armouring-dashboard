// Land filling and barricading app: the pure logic ported from reference/khg-apps/land-filling.html. No network, no live sheet.
import { describe, expect, it } from "vitest";
import {
  AGENDA_SKIP, DAY, EMPTY, LF_TABS, RATE_HEADER_ROW, WALL_TABS,
  agenda, barOf, budget, build, cnt, costAgg, costRows, costTile, dueOf, field, fmtD, istToday, landOf, landSorted, last7, lastRev, late, lk, MAT, num,
  parseActivities, parseMeetings, parseQuotes, parseRates, parseRequirements, parseVehicles, pd, quoDet, rateCards, statusChip, statusColour, wallOf, wk, wkDet,
  type Activity, type LandfillData, type Vehicle,
} from "../../../lib/khg/apps/land-filling.ts";
import type { LiveRead } from "../../../lib/khg/live.ts";

const TODAY = Date.UTC(2026, 11, 15);
const act = (p: Partial<Activity>): Activity => ({ id: "LF01", group: "Filling", title: "Fly ash", owner: "", vendor: "", finish: "", status: "In Progress", blocker: "", next: "", nextDue: "", lastUpdate: "", ...p });
const veh = (day: number, m: string, s: string, q: number, amt: number): Vehicle => ({ d: TODAY - day * DAY, m, s, q, amt });

describe("dates and numbers", () => {
  it("reads the sheet's dates, also without the second dash", () => {
    expect(pd("22-Oct-2026")).toBe(Date.UTC(2026, 9, 22));
    expect(pd("10-Nov2026")).toBe(Date.UTC(2026, 10, 10));
    expect(pd("21-Nov-2026 (recd 03-Dec)")).toBe(Date.UTC(2026, 10, 21));
    expect(pd("22-Oct-26")).toBeNull();
    expect(pd("22-Xyz-2026")).toBeNull();
    expect(pd("")).toBeNull();
  });
  it("today in India changes at 18:30 UTC", () => {
    expect(istToday(new Date("2026-12-14T18:29:00Z"))).toBe(Date.UTC(2026, 11, 14));
    expect(istToday(new Date("2026-12-14T18:30:00Z"))).toBe(TODAY);
  });
  it("late is strictly before today; no date is not late", () => {
    expect(late("14-Dec-2026", TODAY)).toBe(true);
    expect(late("15-Dec-2026", TODAY)).toBe(false);
    expect(late("", TODAY)).toBe(false);
  });
  it("formats days, lakh and numbers", () => {
    expect(fmtD(Date.UTC(2026, 11, 5))).toBe("05-Dec");
    expect(lk("8,96,000")).toBe("₹8.96 L");
    expect(lk("Rs 30,29,000")).toBe("₹30.29 L");
    expect(lk("")).toBe("—");
    expect(num("₹1,300.50")).toBe(1300.5);
    expect(num("n/a")).toBe(0);
  });
});

describe("status", () => {
  it("colour and chip by status", () => {
    expect(statusColour("Completed")).toBe("var(--ok)");
    expect(statusColour("Cancelled")).toBe("#9aa6b2");
    expect(statusColour("On Hold")).toBe("#f2c14e");
    expect(statusColour("In Progress")).toBe("#2a6fdb");
    expect(statusChip("Done")).toBe("ok");
    expect(statusChip("Cancelled")).toBe("grey");
    expect(statusChip("Not Started")).toBe("amb");
    expect(statusChip("In Progress")).toBe("");
  });
});

describe("reading tabs by header", () => {
  it("field takes the first header that matches, text or pattern", () => {
    const r = { "Activity ID": "LF01", "Amount Rs": "100", Remarks: "x" };
    expect(field(r, "activity id")).toBe("LF01");
    expect(field(r, "Amount", /^amount/i)).toBe("100");
    expect(field(r, "Nothing")).toBe("");
  });
  it("activities: rows without an id are left out", () => {
    const rows: Record<string, string>[] = [
      { "Activity ID": "LF11", Workstream: "Barricading", "Activity / milestone": "Drawing", "Responsible Person": "Mohit", Contractor: "Arya", "Planned Finish": "20-Nov-2026", Status: "To confirm", "Blocker / clarification": "b", "Next Action": "n", "Next Action Due": "25-Nov-2026", "Last Meeting Update": "u" },
      { "Activity ID": "", Workstream: "Barricading" },
    ];
    expect(parseActivities(rows)).toEqual([{ id: "LF11", group: "Barricading", title: "Drawing", owner: "Mohit", vendor: "Arya", finish: "20-Nov-2026", status: "To confirm", blocker: "b", next: "n", nextDue: "25-Nov-2026", lastUpdate: "u" }]);
  });
  it("vehicles: need a vehicle reference and a readable date; material in capitals", () => {
    const row = (o: Record<string, string>) => ({ Date: "10-Dec-2026", "Material / service": " Fly ash ", "Supplier / contractor": " ABC ", "Vehicle / bill reference": "WB-1", Quantity: "32.5", "Amount Rs": "12,000", ...o });
    expect(parseVehicles([row({}), row({ "Vehicle / bill reference": "" }), row({ Date: "soon" }), row({ "Material / service": "" })])).toEqual([
      { d: Date.UTC(2026, 11, 10), m: "FLY ASH", s: "ABC", q: 32.5, amt: 12000 },
      { d: Date.UTC(2026, 11, 10), m: "OTHER", s: "ABC", q: 32.5, amt: 12000 },
    ]);
  });
  it("meetings: only SUMMARY rows, the lead-in cut", () => {
    const rows = [
      { Date: "08-Dec-2026", "Activity ID": "SUMMARY", Activity: "Meeting summary – Land filling review" },
      { Date: "08-Dec-2026", "Activity ID": "LF03", Activity: "Compaction" },
      { Date: "", "Activity ID": "SUMMARY", Activity: "x" },
    ];
    expect(parseMeetings(rows)).toEqual([{ d: Date.UTC(2026, 11, 8), t: "Land filling review" }]);
  });
  it("requirements, rates (item carried down) and quotations", () => {
    expect(parseRequirements([{ "Item / service": "Fly ash", "Estimated Purchase Rs": "5,00,000" }, { "Item / service": "" }])).toEqual([{ item: "Fly ash", est: "5,00,000" }]);
    const rates = parseRates([
      { Item: "BARRICADING POSTS", Qty: "344", Vendor: "Arya Construction", Rate: "1,300", Status: "", Remarks: "" },
      { Item: "", Qty: "", Vendor: "Bose", Rate: "1,658.78", Status: "PO DONE", Remarks: "r" },
      { Item: "", Qty: "", Vendor: "", Rate: "" },
    ]);
    expect(rates.map((r) => [r.it, r.v, r.rate])).toEqual([["BARRICADING POSTS", "Arya Construction", "1,300"], ["BARRICADING POSTS", "Bose", "1,658.78"]]);
    expect(parseQuotes([{ Vendor: "Bose", "Quotation date": "01-Dec-2026", "Wall type": "Precast", "Length quoted (m)": "300", "Total amount (Rs)": "8,96,000", "Per metre (Rs)": "2,987", "GST included?": "No", "Quotation file link": "https://x", Remarks: "" }, { Vendor: "" }])).toHaveLength(1);
  });
});

describe("build", () => {
  const at = new Date("2026-12-15T06:00:00Z");
  const notShared: LiveRead = { ok: false, reason: "not-shared", message: "This sheet is not shared with the app's Google service account yet." };
  it("a sheet that is not shared gives its reason line and no rows; the other sheet still shows", () => {
    const wall: LiveRead = { ok: true, at, tabs: [{ tab: WALL_TABS.quotations, rows: [["Vendor", "Total amount (Rs)"], ["Bose", "8,96,000"]] }] };
    const r = build(notShared, wall, at);
    expect(r.notices).toEqual(["Land filling sheet: This sheet is not shared with the app's Google service account yet."]);
    expect(r.data.act).toEqual([]);
    expect(r.data.veh).toEqual([]);
    expect(r.data.mtgs).toEqual([]);
    expect(r.data.rates).toEqual([]);
    expect(r.data.quo.map((q) => q.vendor)).toEqual(["Bose"]);
    expect(r.today).toBe(TODAY);
    expect(r.updated).toMatch(/^Updated /);
  });
  it("neither sheet readable: two notices, empty data, no time", () => {
    const r = build(notShared, notShared, at);
    expect(r.notices).toHaveLength(2);
    expect(r.data).toEqual(EMPTY);
    expect(r.updated).toBeNull();
  });
  it("the rate tab's headers are on its third row", () => {
    const lf: LiveRead = { ok: true, at, tabs: [{ tab: LF_TABS.rates, rows: [["LAND FILLING RATE"], [], ["Sl", "Item", "Qty", "Vendor", "", "Rate"], ["1", "GSB", "500 t", "XYZ", "", "950"]] }] };
    expect(RATE_HEADER_ROW).toBe(2);
    expect(build(lf, notShared, at).data.rates).toEqual([{ it: "GSB", qty: "500 t", v: "XYZ", rate: "950", st: "", doc: "", rem: "" }]);
  });
});

describe("activities", () => {
  const A = [
    act({ id: "LF01", status: "Completed" }),
    act({ id: "LF02", finish: "01-Dec-2026" }),
    act({ id: "LF03", nextDue: "20-Dec-2026", finish: "01-Dec-2026" }),
    act({ id: "LF11", group: "Barricading", nextDue: "25-Nov-2026" }),
    act({ id: "LF17", group: "Boundary wall", status: "Cancelled", finish: "01-Nov-2026" }),
  ];
  it("splits by group", () => {
    expect(landOf(A).map((a) => a.id)).toEqual(["LF01", "LF02", "LF03"]);
    expect(barOf(A).map((a) => a.id)).toEqual(["LF11"]);
    expect(wallOf(A).map((a) => a.id)).toEqual(["LF17"]);
  });
  it("counts open, and late by next-action date or planned finish", () => {
    const c = cnt(landOf(A), TODAY);
    expect(c.o.map((a) => a.id)).toEqual(["LF02", "LF03"]);
    expect(c.ld.map((a) => a.id)).toEqual(["LF02", "LF03"]);
    expect(cnt(wallOf(A), TODAY).o).toEqual([]);
  });
  it("the card's date is the next-action date, else the planned finish; closed is never late", () => {
    expect(dueOf(A[2], TODAY)).toEqual({ due: "20-Dec-2026", lt: false });
    expect(dueOf(A[1], TODAY)).toEqual({ due: "01-Dec-2026", lt: true });
    expect(dueOf(A[4], TODAY)).toEqual({ due: "01-Nov-2026", lt: false });
  });
  it("closed activities go last", () => {
    expect(landSorted(A).map((a) => a.id)).toEqual(["LF02", "LF03", "LF01"]);
  });
});

describe("vehicles and cost", () => {
  const V = [veh(0, "FLY ASH", "ABC", 30, 9000), veh(0, "GSB", "XYZ", 20, 20000), veh(6, "FLY ASH", "ABC", 31, 9300), veh(7, "FLY ASH", "ABC", 32, 9600), veh(-1, "GSB", "XYZ", 10, 10000)];
  it("last 7 days = today and the six days before; future entries left out", () => {
    expect(last7(V, TODAY)).toHaveLength(3);
    expect(wk(V, TODAY)).toEqual({ count: 3, tonnes: "81", byMaterial: "FLY ASH 2 · GSB 1" });
    expect(wk([], TODAY).byMaterial).toBe("No entries");
  });
  it("the 7-day bars, suppliers and the future-date count", () => {
    const w = wkDet(V, TODAY);
    expect(w.days.map((d) => d.n)).toEqual([1, 0, 0, 0, 0, 0, 2]);
    expect(w.mx).toBe(2);
    expect(w.mats).toEqual(["FLY ASH", "GSB"]);
    expect(w.bySupplier).toBe("ABC 2 (61 t) · XYZ 1 (20 t)");
    expect(w.fut).toBe(1);
    expect(wkDet([], TODAY).bySupplier).toBe("—");
  });
  it("material names", () => {
    expect([MAT("FLY ASH"), MAT("GSB 40MM"), MAT("STONE DUST"), MAT("MORRUM")]).toEqual(["Fly ash", "GSB", "Stone dust", "Morrum"]);
  });
  it("spent, budget and percent used per material", () => {
    const d: LandfillData = { ...EMPTY, veh: V, req: [{ item: "Fly ash", est: "20,000" }, { item: "Stone dust", est: "50,000" }] };
    expect(costAgg(V).get("Fly ash")).toEqual({ n: 3, q: 93, a: 27900 });
    expect([...budget(d.req)]).toEqual([["Fly ash", 20000], ["Stone dust", 50000]]);
    expect(costTile(d, TODAY)).toEqual({ spent: "₹0.48 L", budget: "₹0.70 L", week: "₹0.38 L", byMaterial: "Fly ash ₹0.28 L · GSB ₹0.20 L" });
    const rows = costRows(d, TODAY);
    expect(rows.map((r) => r.k)).toEqual(["Fly ash", "GSB", "Stone dust"]);
    expect(rows[0]).toMatchObject({ over: true, budget: "₹0.20 L · 140% used", bar: 100, spent: "₹0.28 L · 3 vehicles · 93 t · avg ₹300/t", week: "₹0.18 L · 2 vehicles" });
    expect(rows[1]).toMatchObject({ over: false, budget: "not set in Requirements tab", bar: null });
    expect(rows[2]).toMatchObject({ spent: "₹0.00 L · 0 vehicles · 0 t", bySupplier: "—", week: "nothing" });
    expect(costTile(EMPTY, TODAY)).toEqual({ spent: "₹0.00 L", budget: null, week: "₹0.00 L", byMaterial: "" });
  });
});

describe("rates and quotations", () => {
  const R = [
    { it: "BARRICADING POSTS", qty: "344", v: "Arya", rate: "1,300", st: "", doc: "", rem: "" },
    { it: "BARRICADING POSTS", qty: "344", v: "Bose", rate: "", st: "WORK ODER", doc: "", rem: "" },
    { it: "BOUNDARY WALL", qty: "", v: "Bose", rate: "2,987", st: "", doc: "", rem: "" },
  ];
  it("one card per item, or the matching item only", () => {
    expect(rateCards(R).map((c) => [c.it, c.rows.length])).toEqual([["BARRICADING POSTS", 2], ["BOUNDARY WALL", 1]]);
    const [c] = rateCards(R, /BARRIC/i);
    expect(c.rows.map((r) => [r.ok, r.showQty])).toEqual([[false, false], [true, true]]);
    expect(rateCards(R, /DRAIN/i)).toEqual([]);
  });
  it("quotation bars: widest = highest, lowest marked, only https file links", () => {
    const q = (vendor: string, amount: string, file: string) => ({ vendor, date: "", type: "", length: "", amount, perM: "2,987", gst: "", file, remarks: "" });
    const L = quoDet([q("Bose", "8,96,000", "https://drive/x"), q("Mallick", "30,29,000", "javascript:alert(1)")]);
    expect(L.map((x) => [x.total, x.lowest, Math.round(x.width), x.fileHref, x.gstText, x.perMText])).toEqual([
      ["₹8.96 L", true, 30, "https://drive/x", "not stated", "₹2,987 per m · "],
      ["₹30.29 L", false, 100, null, "not stated", "₹2,987 per m · "],
    ]);
  });
});

describe("reviews", () => {
  it("last review: red after 7 days; none found without a land filling summary", () => {
    expect(lastRev([], TODAY)).toEqual({ text: "Last review: none found", background: null });
    expect(lastRev([{ d: TODAY - DAY, t: "Land filling review" }, { d: TODAY, t: "Cranes" }], TODAY)).toEqual({ text: "Last land filling review: 14-Dec (1 day ago)", background: "var(--acc)" });
    expect(lastRev([{ d: TODAY - 8 * DAY, t: "land fill" }], TODAY).background).toBe("var(--bad)");
  });
  it("next review: a week after the last, or due now by tomorrow", () => {
    const soon = agenda({ ...EMPTY, mtgs: [{ d: TODAY - 2 * DAY, t: "Land filling" }] }, TODAY);
    expect(soon.heading).toBe("Next land filling review: by Sun 20-Dec");
    expect(soon.why).toContain("; the last was 13-Dec.");
    const none = agenda(EMPTY, TODAY);
    expect(none.heading).toBe("Next land filling review: due now – hold by Wed 16-Dec");
    expect(none.items).toHaveLength(3);
    expect(none.items[1].text).toContain("quotes in: none –");
    expect(none.items[2].text).toBe(" 0 (none). Is this enough to finish fly ash and GSB? New finish date.");
  });
  it("late open activities become points, oldest first, without the fixed ones", () => {
    const d: LandfillData = {
      ...EMPTY,
      act: [
        act({ id: "LF05", title: "GSB", owner: "Anupam", finish: "05-Dec-2026", next: "• Order GSB\n• Second line" }),
        act({ id: "LF02", title: "Fly ash", nextDue: "01-Dec-2026" }),
        act({ id: "LF11", group: "Barricading", nextDue: "25-Nov-2026" }),
        act({ id: "LF09", status: "Done", finish: "01-Nov-2026" }),
      ],
    };
    expect(AGENDA_SKIP).toContain("LF11");
    expect(agenda(d, TODAY).items.slice(3)).toEqual([
      { head: "LF02 Fly ash", text: " – late since 01-Dec-2026. Ask owner: status and new date" },
      { head: "LF05 GSB", text: " – late since 05-Dec-2026. Ask Anupam: Order GSB" },
    ]);
  });
});

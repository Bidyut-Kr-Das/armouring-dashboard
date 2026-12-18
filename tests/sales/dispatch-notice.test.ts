import { describe, expect, it } from "vitest";
import { addressesFor, buildNotices, noticeSettingFrom, type BillLine } from "../../lib/sales/dispatch-notice.ts";

const d = (s: string) => new Date(`${s}T00:00:00Z`);
const line = (billNo: string, day: string, more: Partial<BillLine> = {}): BillLine => ({
  billNo, billDate: d(day), contractNo: "S426Y-00084", itemName: "3 CORE X 2.5 SQ. MM. CU/ARD", itemCode: "FG1", um: "KM", qty: 1.5,
  poNo: "7300002983(BRIJ).", transporter: "ROAD TRANSHIPERS OF INDIA", lrNo: "RTI/2451", lrDate: d(day), truckNo: "WB23F6776", toPlace: "BRIJ", ...more,
});
const party = new Map([["S426Y-00084", "G.R.INFRAPROJECTS LTD."]]);

describe("dispatch notice setting", () => {
  it("is off with no addresses by default", () => {
    expect(noticeSettingFrom(undefined)).toEqual({ enabled: false, from: null, cc: [], to: {} });
  });
  it("keeps only valid mail addresses, keyed loosely", () => {
    const s = noticeSettingFrom({ enabled: true, from: "2026-12-18", cc: "a@laserpowerinfra.com, junk", to: { "7300002983": ["naveen.kumar6@grinfra.com", "x"] } });
    expect(s.cc).toEqual(["a@laserpowerinfra.com"]);
    expect(addressesFor(s, "G.R.INFRAPROJECTS LTD.", "7300002983(BRIJ).")).toEqual(["naveen.kumar6@grinfra.com"]);
  });
  it("falls back from PO to party", () => {
    const s = noticeSettingFrom({ to: { "G.R. Infraprojects Ltd": ["p@grinfra.com"] } });
    expect(addressesFor(s, "G.R.INFRAPROJECTS LTD.", "999")).toEqual(["p@grinfra.com"]);
    expect(addressesFor(s, "OTHER LTD", "999")).toEqual([]);
  });
});

describe("buildNotices", () => {
  const s = noticeSettingFrom({ enabled: true, from: "2026-11-29", to: { "7300002983": ["naveen.kumar6@grinfra.com"] } });
  it("groups one PO's invoices of one day into one mail, items listed per invoice", () => {
    const n = buildNotices([line("LP26Y-04088", "2026-11-29"), line("LP26Y-04087", "2026-11-29"), line("LP26Y-04087", "2026-11-29", { itemName: "5 CORE", qty: 2 })], party, new Set(), s);
    expect(n).toHaveLength(1);
    expect(n[0].bills).toEqual(["LP26Y-04087", "LP26Y-04088"]);
    expect(n[0].subject).toBe("Dispatch intimation || PO 7300002983 (BRIJ) || Invoice nos. LP26Y-04087 to LP26Y-04088 dated 29-Nov-2026");
    expect(n[0].body).toContain("2 invoices have been generated on 29-Nov-2026 against your PO no. 7300002983 (BRIJ)");
    expect(n[0].body).toContain("LR no.: RTI/2451 dated 29-Nov-2026   Vehicle no.: WB23F6776");
    expect(n[0].body).toContain("   - 5 CORE: 2 KM");
    expect(n[0].blocked).toBeNull();
  });
  it("splits by day, skips invoices already noticed and ones before 'from'", () => {
    const n = buildNotices([line("A", "2026-11-28"), line("B", "2026-11-29"), line("C", "2026-11-30"), line("D", "2026-11-30")], party, new Set(["D"]), s);
    expect(n.map((x) => x.bills)).toEqual([["B"], ["C"]]);
  });
  it("blocks a notice with no client address instead of guessing one", () => {
    const n = buildNotices([line("A", "2026-12-01", { poNo: "111", contractNo: "X" })], new Map([["X", "OTHER LTD"]]), new Set(), s);
    expect(n[0].to).toEqual([]);
    expect(n[0].blocked).toMatch(/No client mail address is set for OTHER LTD/);
  });
});

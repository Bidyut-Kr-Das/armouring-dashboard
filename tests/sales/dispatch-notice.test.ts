import { describe, expect, it } from "vitest";
import { addressesFor, buildNotices, logisticsByBill, noticeSettingFrom, type BillLine } from "../../lib/sales/dispatch-notice.ts";

const d = (s: string) => new Date(`${s}T00:00:00Z`);
const line = (billNo: string, day: string, more: Partial<BillLine> = {}): BillLine => ({
  billNo, billDate: d(day), contractNo: "S426Y-00084", itemName: "3 CORE X 2.5 SQ. MM. CU/ARD", itemCode: "FG1", um: "KM", qty: 1.5,
  poNo: "7300002983(BRIJ).", transporter: "ROAD TRANSHIPERS OF INDIA", lrNo: "RTI/2451", lrDate: d(day), truckNo: "WB23F6776", toPlace: "BRIJ", ...more,
});
const party = new Map([["S426Y-00084", "G.R.INFRAPROJECTS LTD."]]);

describe("dispatch notice setting", () => {
  it("is off with no addresses by default", () => {
    expect(noticeSettingFrom({})).toEqual({ enabled: false, from: null, cc: [], to: {}, owners: ["PUJA AGARWAL", "SK TOUHID ALAM"], skipClasses: ["GOV. PARTIES", "RAILWAYS"] });
    expect(noticeSettingFrom(undefined)).toEqual({ enabled: true, from: "2026-12-21", cc: [], to: {}, owners: ["PUJA AGARWAL", "SK TOUHID ALAM"], skipClasses: ["GOV. PARTIES", "RAILWAYS"] });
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

describe("logistics join", () => {
  it("takes DI and driver from the delivery sheet, else the driver from the auction truck under the same FO", () => {
    const lg = logisticsByBill(
      [{ billNo: "LP26Y-04087", truckNo: "WB23F6776", foNo: "FO26N-00169" }, { billNo: "LP26Y-04103", truckNo: "MH 13 DQ 7446", foNo: "fo26n-00167" }],
      [{ invoiceNo: "LP26Y-04087", diNo: "D126Y-1245", driverPhone: "8617576367" }, { invoiceNo: "LP26Y-04103", diNo: "D126Y-1245, D126Y-1250", driverPhone: "" }],
      [{ foNo: "FO26N-00167", truckNo: "MH13DQ7446", driverMobile: "+91 96570 20577" }],
    );
    expect(lg.get("LP26Y-04087")).toEqual({ diNos: ["D126Y-1245"], driverPhone: "+91 86175 76367" });
    expect(lg.get("LP26Y-04103")).toEqual({ diNos: ["D126Y-1245", "D126Y-1250"], driverPhone: "+91 96570 20577" });
  });
  it("puts the DI and driver into the client mail", () => {
    const s = noticeSettingFrom({ to: { "7300002983": ["n@grinfra.com"] } });
    const n = buildNotices([line("LP26Y-04087", "2026-11-29")], party, new Set(), s, new Map([["LP26Y-04087", { diNos: ["D126Y-1245"], driverPhone: "+91 86175 76367" }]]));
    expect(n[0].diNos).toEqual(["D126Y-1245"]);
    expect(n[0].body).toContain("Invoice no. LP26Y-04087 dated 29-Nov-2026 (against DI no. D126Y-1245)");
    expect(n[0].body).toContain("Vehicle no.: WB23F6776   Driver: +91 86175 76367");
  });
});

describe("who is mailed", () => {
  const s = noticeSettingFrom({ to: { "7300002983": ["n@grinfra.com"], "111": ["x@y.com"] } });
  const lines = [line("A", "2026-12-01"), line("B", "2026-12-01", { contractNo: "GOVT", poNo: "111" }), line("C", "2026-12-02", { contractNo: "OTHER", poNo: "111" }), line("D", "2026-12-03", { contractNo: "NOCLASS", poNo: "111" })];
  const meta = new Map([
    ["S426Y-00084", { owner: "PUJA AGARWAL", accountClass: "PROJECT" }],
    ["GOVT", { owner: "SK TOUHID ALAM", accountClass: "GOV. PARTIES" }],
    ["OTHER", { owner: "ANIRUDDHA BANERJEE", accountClass: "PRIVATE PARTIES" }],
    ["NOCLASS", { owner: "SK TOUHID ALAM", accountClass: null }],
  ]);
  it("only Puja's and Touhid's contracts, never government ones; an unknown class is held", () => {
    const n = buildNotices(lines, party, new Set(), s, new Map(), meta);
    expect(n.map((x) => [x.bills[0], x.blocked ? "held" : "goes"])).toEqual([["A", "goes"], ["D", "held"]]);
  });
});

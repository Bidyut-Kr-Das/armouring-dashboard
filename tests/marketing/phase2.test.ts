// Marketing module, phase 2: QR line match and tender fit (docs/marketing/03-Developer-Guide.md §5.2, §5.3), the QR
// report snapshot (R4), the trial log's lock (§3.7), the follow-up lists (§5.4) and viability reviews (§3.11).
import { describe, expect, it, vi } from "vitest";
import { matchLine, missingDocuments, tenderFit, type Evidence, type QrLine, type Supply } from "../../lib/marketing/qr.ts";

const TODAY = "2026-12-14";

vi.setConfig({ testTimeout: 60_000 });

const line = (o: Partial<QrLine>): QrLine => ({ category: "Supply experience", min_value: 300, period_years: 7, certificate_required: false, mandatory: true, match_status: "Unchecked", ...o });
const sup = (order: string, qty: number, o: Partial<Supply> = {}): Supply => ({ order, date: "2024-06-01", qty, value: 0, verified: false, ...o });
const ev = (o: Partial<Evidence>): Evidence => ({ supplies: [], years: [], typeTests: [], ...o });

describe("QR line match (§5.2)", () => {
  it("supply experience: sum of supplies inside the look-back window against the minimum", () => {
    const supplies = [sup("A / PO-1", 200), sup("B / PO-2", 150), sup("C / PO-3", 500, { date: "2018-01-01" }), sup("D / PO-4", 500, { date: null })];
    expect(matchLine(line({}), ev({ supplies }), TODAY, null)).toMatchObject({ status: "Met", evidence: ["A / PO-1", "B / PO-2"], gap: null });
    expect(matchLine(line({ min_value: 400 }), ev({ supplies }), TODAY, null)).toMatchObject({ status: "Not met", gap: "Supplied 350 against 400 needed" });
    expect(matchLine(line({ min_value: 400, period_years: null }), ev({ supplies }), TODAY, null)?.status).toBe("Met"); // no window: every supply counts
    expect(matchLine(line({ min_value: null }), ev({ supplies }), TODAY, null)?.status).toBe("Unchecked");
    expect(matchLine(line({}), ev({ supplies: [sup("A / PO-1", 300, { date: "2019-12-14" })] }), TODAY, null)?.status).toBe("Met"); // the window's first day counts
    expect(matchLine(line({}), ev({ supplies: [sup("A / PO-1", 300, { date: "2019-12-13" })] }), TODAY, null)?.status).toBe("Not met");
  });
  it("supply experience: Partly when met only with supplies that lack a verified certificate the QR demands", () => {
    const supplies = [sup("A / PO-1", 200, { verified: true }), sup("B / PO-2", 150)];
    expect(matchLine(line({ certificate_required: true }), ev({ supplies }), TODAY, null)).toEqual({ status: "Partly", evidence: ["A / PO-1", "B / PO-2"], gap: "Verified performance certificate missing for: B / PO-2" });
    expect(matchLine(line({ certificate_required: true, min_value: 200 }), ev({ supplies }), TODAY, null)).toMatchObject({ status: "Met", evidence: ["A / PO-1"] });
  });
  it("single order value: any one order (its bills together) at or above the minimum", () => {
    const supplies = [sup("A / PO-1", 0, { value: 60 }), sup("A / PO-1", 0, { value: 50 }), sup("B / PO-2", 0, { value: 90 })];
    const l = line({ category: "Single order value", min_value: 100 });
    expect(matchLine(l, ev({ supplies }), TODAY, null)).toMatchObject({ status: "Met", evidence: ["A / PO-1"] });
    expect(matchLine({ ...l, min_value: 111 }, ev({ supplies }), TODAY, null)?.status).toBe("Not met");
  });
  it("turnover: average of the last N audited years; net worth: the latest audited year", () => {
    const years = [
      { fy: "2025-26", turnover: 900, net_worth: 50, audited: false },
      { fy: "2024-25", turnover: 60, net_worth: -5, audited: true },
      { fy: "2023-24", turnover: 50, net_worth: 40, audited: true },
      { fy: "2022-23", turnover: 40, net_worth: 30, audited: true },
      { fy: "2021-22", turnover: 10, net_worth: 20, audited: true },
    ];
    const t = line({ category: "Turnover", min_value: 50, period_years: 3 });
    expect(matchLine(t, ev({ years }), TODAY, null)).toMatchObject({ status: "Met", evidence: ["FY 2024-25", "FY 2023-24", "FY 2022-23"] });
    expect(matchLine({ ...t, min_value: 50.01 }, ev({ years }), TODAY, null)?.status).toBe("Not met");
    expect(matchLine({ ...t, period_years: 5 }, ev({ years }), TODAY, null)).toMatchObject({ status: "Unchecked", gap: "Only 4 audited year(s) in the Credentials Master, 5 needed" });
    const n = line({ category: "Net worth", min_value: null, period_years: null });
    expect(matchLine(n, ev({ years }), TODAY, null)).toMatchObject({ status: "Not met", evidence: ["FY 2024-25"] }); // "positive, as worded"
    expect(matchLine(n, ev({ years: years.slice(2) }), TODAY, null)?.status).toBe("Met");
    expect(matchLine({ ...n, min_value: 45 }, ev({ years: years.slice(2) }), TODAY, null)?.status).toBe("Not met");
    expect(matchLine(n, ev({ years: [] }), TODAY, null)?.status).toBe("Unchecked");
  });
  it("type test: a report valid on the submission date", () => {
    const l = line({ category: "Type test", min_value: null });
    const typeTests = [{ certNo: "CPRI-1", expire: "2026-12-31" }, { certNo: "ERDA-2", expire: "2025-01-01" }];
    expect(matchLine(l, ev({ typeTests }), TODAY, "2026-12-31")).toMatchObject({ status: "Met", evidence: ["Type test CPRI-1"] });
    expect(matchLine(l, ev({ typeTests }), TODAY, "2027-01-01")).toMatchObject({ status: "Not met", gap: "Type test report(s) found but none valid on 2027-01-01: CPRI-1, ERDA-2" });
    // one that ran out during Covid counts up to 30-09-2022, with CEA's letter (user, 16-Dec-26)
    const covid = [{ certNo: "CPRI-0", expire: "2021-05-02" }];
    expect(matchLine(l, ev({ typeTests: covid }), TODAY, "2022-09-30")).toMatchObject({ status: "Partly", evidence: ["Type test CPRI-0"] });
    expect(matchLine(l, ev({ typeTests: covid }), TODAY, "2022-10-01")).toMatchObject({ status: "Not met" });
    // the tests the requirement names, against those read in the report
    const read = [{ certNo: "CPRI-1", expire: "2026-12-31", tests: ["Hot set test"] }];
    expect(matchLine(l, ev({ typeTests: read, testsAsked: ["Hot set test"] }), TODAY, "2026-12-31")).toMatchObject({ status: "Met", evidence: ["Type test CPRI-1: Hot set test"] });
    expect(matchLine(l, ev({ typeTests: read, testsAsked: ["Impulse withstand test"] }), TODAY, "2026-12-31")).toMatchObject({ status: "Partly", gap: "Test not found in the valid reports read: Impulse withstand test" });
    expect(matchLine(l, ev({}), TODAY, null)).toMatchObject({ status: "Not met", gap: "No type test report found" });
  });
  it("has no formula for capacity, ISO/BIS and other lines: they stay as set by hand", () => {
    for (const category of ["Manufacturing capacity", "Certificate (ISO/BIS)", "Other"]) expect(matchLine(line({ category }), ev({}), TODAY, null)).toBeNull();
  });
});

describe("tender fit (§5.3)", () => {
  const l = (match_status: QrLine["match_status"], mandatory = true) => ({ match_status, mandatory });
  it("all Met → Fit; a Not met mandatory line → Not fit; otherwise Gap", () => {
    expect(tenderFit([l("Met"), l("Met")])).toBe("Fit");
    expect(tenderFit([l("Met"), l("Not met")])).toBe("Not fit");
    expect(tenderFit([l("Met"), l("Not met", false)])).toBe("Gap");
    expect(tenderFit([l("Met"), l("Partly")])).toBe("Gap");
    expect(tenderFit([l("Met"), l("Unchecked")])).toBe("Gap");
    expect(tenderFit([l("Unchecked")])).toBe("Not checked");
    expect(tenderFit([])).toBe("Not checked");
  });
  it("lists the missing documents: every Partly line with what is missing", () => {
    expect(missingDocuments([{ match_status: "Partly", gap_note: "certificate for PO-2", requirement_text: "300 km AB cable" }, { match_status: "Not met", gap_note: "x", requirement_text: "y" }])).toEqual(["300 km AB cable: certificate for PO-2"]);
  });
});

// Marketing module, phase 2: QR line match and tender fit (docs/marketing/03-Developer-Guide.md §5.2, §5.3), the QR
// report snapshot (R4), the trial log's lock (§3.7), the follow-up lists (§5.4) and viability reviews (§3.11).
import { describe, expect, it, vi } from "vitest";
import { matchLine, missingDocuments, tenderFit, type Evidence, type QrLine, type Supply } from "../../lib/marketing/qr.ts";
import { issueQrReport, runQrCheck, saveRegister } from "../../lib/marketing/qr-write.ts";
import { REGISTERS } from "../../lib/marketing/registers.ts";
import { saveRecord, saveRules, transition } from "../../lib/marketing/write.ts";
import { MARKETING_TABLES } from "../../lib/tables/defs-marketing.ts";
import type { Db } from "../../lib/tender/sql.ts";
import { freshDb, ME, tableRows, TODAY } from "./_db.ts";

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

const QR = REGISTERS["qr-line"];
const newTender = (db: Db, o: Record<string, unknown> = {}) => saveRecord(db, REGISTERS.tender, null, { source: "GeM", client_name: "WBSEDCL", last_submission_date: "2026-12-21", ...o }, ME, TODAY);
const supply = (db: Db, id: string, party: string, po: string, date: string, qty: number, amt: number) =>
  db.query(`INSERT INTO "SupplyHistory" (id, "updatedAt", "partyName", "partyRefNo", "itemSchedule", "saleBillNumber", "itemCode", "saleBillDate", "invoiceQty", "invoiceAmt") VALUES ($1, now(), $2, $3, 'LT AB CABLE', $1, 'I1', $4, $5, $6)`, [id, party, po, date, qty, amt]);

describe("QR check on a tender (§5.2, §5.3, R4)", () => {
  it("checks the lines against sale bills, certificates and financial years, stores the fit, and freezes the issued report", async () => {
    const db = await freshDb();
    const id = await newTender(db);
    await supply(db, "s1", "WBSEDCL", "PO-1", "15-Mar-24", 200, 900);
    await supply(db, "s2", "APDCL", "PO-2", "2025-02-01T00:00:00.000Z", 150, 400);
    await supply(db, "s3", "APDCL", "PO-0", "01-Jan-15", 999, 5000); // outside 7 years
    await db.query(`INSERT INTO performance_certificates (id, serial, "updatedAt") VALUES ('c1', 1, now())`);
    await db.query(`INSERT INTO "_CertSupplyHistory" ("A", "B") VALUES ('c1', 's1')`);
    await saveRecord(db, REGISTERS["financial-year"], null, { fy: "2024-25", turnover: "80", net_worth: "10", audited: "on" }, ME, TODAY);
    const base = { tender_id: id, qr_type: "Technical", mandatory: "on" };
    const exp = await saveRecord(db, QR, null, { ...base, category: "Supply experience", requirement_text: "300 km AB cable in 7 years", min_value: "300", period_years: "7", item_match: "ab cable", certificate_required: "on" }, ME, TODAY);
    await saveRecord(db, QR, null, { ...base, qr_type: "Financial", category: "Turnover", requirement_text: "Avg turnover 50 Cr, 1 year", min_value: "50", period_years: "1" }, ME, TODAY);
    const iso = await saveRecord(db, QR, null, { ...base, category: "Certificate (ISO/BIS)", requirement_text: "ISO 9001", match_status: "Met" }, ME, TODAY);
    const noItem = await saveRecord(db, QR, null, { ...base, category: "Type test", requirement_text: "Type test for 1.1 kV", mandatory: "" }, ME, TODAY);

    const first = await runQrCheck(db, id, ME, TODAY);
    expect(first.fit).toBe("Gap"); // certificate c1 is not verified yet → Partly
    expect(first.missing).toEqual(["300 km AB cable in 7 years: Verified performance certificate missing for: WBSEDCL / PO-1; APDCL / PO-2"]);
    const rows = async () => Object.fromEntries((await tableRows(db, MARKETING_TABLES["mkt-qr-lines"], { key: id })).map((r) => [r.id, r]));
    expect((await rows())[exp]).toMatchObject({ status: "Partly", evidence: "WBSEDCL / PO-1; APDCL / PO-2", tenderRef: expect.stringMatching(/^TND-/) });
    expect((await rows())[iso]).toMatchObject({ status: "Met" }); // set by hand: untouched
    expect((await rows())[noItem]).toMatchObject({ status: "Unchecked", gap: "Say which item schedule / item name counts for this line" });
    expect((await db.query("SELECT fit_result FROM mkt_tender")).rows[0].fit_result).toBe("Gap");

    const report = await issueQrReport(db, id, ME);
    // one verified certificate is not enough for 300: still Partly; lower the line to what the verified supply covers
    await saveRecord(db, REGISTERS.cert, "c1", { verification_status: "Verified", verification_method: "Letter from the utility" }, ME, TODAY);
    await saveRecord(db, QR, exp, { min_value: "200" }, ME, TODAY);
    await db.query("DELETE FROM mkt_qr_line WHERE id::text = $1", [noItem]);
    expect((await runQrCheck(db, id, ME, TODAY)).fit).toBe("Fit");
    expect((await rows())[exp]).toMatchObject({ status: "Met", evidence: "WBSEDCL / PO-1", gap: null });
    const [issued] = await tableRows(db, MARKETING_TABLES["mkt-qr-reports"], { key: id });
    expect(issued).toMatchObject({ id: report, fit: "Gap", lines: 4, issuedBy: ME, missing: expect.stringContaining("WBSEDCL / PO-1; APDCL / PO-2") }); // R4: as issued
    expect((await db.query("SELECT action, changes FROM audit_log WHERE table_name = 'mkt_qr_line' AND action = 'QR_CHECK' ORDER BY id")).rows.at(-1)).toMatchObject({ changes: { match_status: { old: "Partly", new: "Met" } } });
    // a line set by hand after the check: the next report states the fit of the lines it freezes, not the stored one
    await saveRecord(db, QR, iso, { match_status: "Not met" }, ME, TODAY);
    await issueQrReport(db, id, ME);
    expect((await tableRows(db, MARKETING_TABLES["mkt-qr-reports"], { key: id })).map((r) => r.fit)).toEqual(["Not fit", "Gap"]);
    expect((await db.query("SELECT fit_result FROM mkt_tender WHERE id::text = $1", [id])).rows[0].fit_result).toBe("Not fit");
    await expect(issueQrReport(db, await newTender(db), ME)).rejects.toThrow(/no QR lines/);
  });
});

describe("QR trial log (§3.7)", () => {
  it("numbers the entries and locks the log after qr_trial_size entries", async () => {
    const db = await freshDb();
    await saveRules(db, { qr_trial_size: "2" }, ME);
    const [a, b, c] = [await newTender(db), await newTender(db), await newTender(db)];
    const T = REGISTERS.trial;
    const first = await saveRegister(db, T, null, { tender_id: a, time_taken_hours: "3", trial_no: "9" }, ME, TODAY);
    await saveRegister(db, T, first, { time_taken_hours: "4", report_accepted_by_team: "on" }, ME, TODAY); // still open: can be corrected
    await expect(saveRegister(db, T, null, { tender_id: a }, ME, TODAY)).rejects.toThrow(); // one entry per tender
    await saveRegister(db, T, null, { tender_id: b, time_taken_hours: "2", client_query_on_qr: "on" }, ME, TODAY);
    await expect(saveRegister(db, T, null, { tender_id: c }, ME, TODAY)).rejects.toThrow(/locked/);
    await expect(saveRegister(db, T, first, { remarks: "late change" }, ME, TODAY)).rejects.toThrow(/locked/);
    expect((await tableRows(db, MARKETING_TABLES["mkt-qr-trial"])).map((r) => [r.trialNo, r.hours, r.accepted, r.clientQuery])).toEqual([[1, 4, true, false], [2, 2, false, true]]);
  });
});

describe("follow-up (§5.4, §3.11)", () => {
  it("lists price bids unopened after the rule's days, flags expired validity, L1 pending and viability pending", async () => {
    const db = await freshDb();
    const submitted = async (on: string, validity: string) => {
      const id = await newTender(db, { bid_validity_days: validity, price_type: "Firm" });
      await db.query("UPDATE mkt_tender SET stage = 'Costing' WHERE id::text = $1", [id]);
      await transition(db, id, "Submitted", {}, ME, on);
      return id;
    };
    const old = await submitted("2026-08-01", "120"); // 135 days ago, valid until 29-Nov
    const valid = await submitted("2026-09-01", "180"); // 104 days ago, valid until 28-Feb
    const recent = await submitted("2026-11-01", "90"); // 43 days ago
    const l1 = await submitted("2026-06-01", "90");
    await transition(db, l1, "Price opened", {}, ME, "2026-12-01");
    await transition(db, l1, "L1", {}, ME, "2026-12-04");
    const unopened = await tableRows(db, MARKETING_TABLES["mkt-price-unopened"], { key: TODAY });
    expect(unopened.map((r) => [r.id, r.daysSince, r.validUntil, r.validityExpired])).toEqual([[old, 135, "2026-11-29", true], [valid, 104, "2027-02-28", false]]);
    expect(await tableRows(db, MARKETING_TABLES["mkt-price-unopened"], { key: "2026-11-30" })).toHaveLength(1); // the second is at 90 days exactly: not yet "more than"
    await saveRules(db, { price_unopened_days: "40" }, ME);
    expect((await tableRows(db, MARKETING_TABLES["mkt-price-unopened"], { key: TODAY })).map((r) => r.id)).toContain(recent);
    expect((await tableRows(db, MARKETING_TABLES["mkt-l1-pending"], { key: TODAY })).map((r) => [r.id, r.resultDate, r.daysSince])).toEqual([[l1, "2026-12-04", 10]]);

    expect(await tableRows(db, MARKETING_TABLES["mkt-viability-pending"])).toHaveLength(4);
    const V = REGISTERS.viability;
    await expect(saveRecord(db, V, null, { tender_id: old, price_type: "Firm", viable: "Viable" }, ME, TODAY)).rejects.toThrow(/Reason is needed/);
    await saveRecord(db, V, null, { tender_id: old, price_type: "Firm", viable: "Not viable", reason: "drum cost under-quoted" }, "asmita@example.com", TODAY);
    await saveRecord(db, V, null, { tender_id: old, price_type: "Variable (PV)", viable: "Viable", reason: "PV covers aluminium" }, "asmita@example.com", TODAY);
    expect((await tableRows(db, MARKETING_TABLES["mkt-viability-pending"])).map((r) => r.id)).not.toContain(old);
    expect((await tableRows(db, MARKETING_TABLES["mkt-viability"], { key: old })).map((r) => [r.priceType, r.viable, r.reviewedBy, r.reviewedOn]).sort()).toEqual([["Firm", "Not viable", "asmita@example.com", TODAY], ["Variable (PV)", "Viable", "asmita@example.com", TODAY]]);
  });
});

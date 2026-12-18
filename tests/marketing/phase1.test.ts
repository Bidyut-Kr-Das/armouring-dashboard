// Marketing module, phase 1: the acceptance checks of docs/marketing/03-Developer-Guide.md §13 (1–5) and the rules of
// §1, §4, §5.1, §8 (MD mail 14-Dec-26). PGlite with the migrations as written.
import { describe, expect, it, vi } from "vitest";
import { REGISTERS } from "../../lib/marketing/registers.ts";
import { dueBand, daysLeft, DEFAULT_RULES, istToday, rulesFrom } from "../../lib/marketing/rules.ts";
import { canMove, CLOSED_STAGES, STAGES, TRANSITIONS } from "../../lib/marketing/stages.ts";
import { importStatusSheet, sheetDay, statusSheetTender } from "../../lib/marketing/status-sheet.ts";
import { attachCertificate, createCertRequests, decideBid, proposeBid, readRules, saveRecord, saveRules, syncTenders, transition } from "../../lib/marketing/write.ts";
import { MARKETING_TABLES } from "../../lib/tables/defs-marketing.ts";
import type { Db } from "../../lib/tender/sql.ts";
import { freshDb, ME, tableRows, TODAY } from "./_db.ts";

vi.setConfig({ testTimeout: 60_000 }); // PGlite + the whole laser schema per test

const T = REGISTERS.tender;
const audits = async (db: Db, table = "mkt_tender") => (await db.query("SELECT actor, action, pk, changes FROM audit_log WHERE table_name = $1 ORDER BY id", [table])).rows;
const tender = async (db: Db, id: string) => (await db.query("SELECT to_jsonb(t) AS row FROM mkt_tender t WHERE id::text = $1", [id])).rows[0].row;
const newTender = (db: Db, o: Record<string, unknown> = {}) => saveRecord(db, T, null, { source: "GeM", client_name: "WBSEDCL", last_submission_date: "2026-12-21", emd_amount: "50000", ...o }, ME, TODAY);
async function toStage(db: Db, id: string, ...stages: string[]) {
  for (const s of stages) await transition(db, id, s, {}, ME, TODAY);
}
const addCert = async (db: Db, id: string, serial: number) => db.query(`INSERT INTO performance_certificates (id, serial, "updatedAt", "certificateName", "partyName") VALUES ($1, $2, now(), 'PC', 'WBSEDCL')`, [id, serial]);

describe("rules and days left (§5.1, §6)", () => {
  it("counts days left on the IST date: it changes at midnight IST, not UTC (§13.2)", () => {
    expect(istToday(new Date("2026-12-14T18:29:59Z"))).toBe("2026-12-14");
    expect(istToday(new Date("2026-12-14T18:30:00Z"))).toBe("2026-12-15");
    expect(daysLeft("2026-12-21", "2026-12-14")).toBe(7);
    expect(daysLeft("2026-12-21", "2026-12-15")).toBe(6);
    expect(daysLeft(null, "2026-12-14")).toBeNull();
  });
  it("red at or below days_left_red, amber at or below days_left_amber", () => {
    expect([7, 8, 15, 16, -2].map((d) => dueBand(d))).toEqual(["Red", "Amber", "Amber", "OK", "Red"]);
    expect(dueBand(8, { ...DEFAULT_RULES, days_left_red: 10 })).toBe("Red");
  });
  it("keeps the guide's seed values for anything missing or malformed", () => {
    expect(DEFAULT_RULES).toEqual({ days_left_red: 7, days_left_amber: 15, price_unopened_days: 90, bg_refund_days: 180, reg_renewal_days: 30, cost_variance_pct: 10, certificate_reminder_days: 7, qr_trial_size: 10, award_missed_days: 180 });
    expect(rulesFrom({ days_left_red: 5, days_left_amber: "x", bg_refund_days: -1 })).toMatchObject({ days_left_red: 5, days_left_amber: 15, bg_refund_days: 180 });
  });
});

describe("stage flow (§4)", () => {
  it("allows only the guide's moves", () => {
    expect(canMove("New", "Under review")).toBe(true);
    expect(canMove("New", "Submitted")).toBe(false);
    expect(canMove("Submitted", "L1")).toBe(false);
    expect(canMove("Price opened", "L1")).toBe(true);
    expect(TRANSITIONS["Order received"]).toEqual(["Contract"]);
    expect(CLOSED_STAGES).toEqual(["No bid", "Dropped", "Not L1", "Contract", "Cancelled", "Bid validity expired"]);
    for (const s of STAGES) for (const to of TRANSITIONS[s]) expect(STAGES).toContain(to);
  });
  it("refuses a move that is not allowed, audits each move with its mail id (R6, R8)", async () => {
    const db = await freshDb();
    const id = await newTender(db);
    await expect(transition(db, id, "Submitted", {}, ME, TODAY)).rejects.toThrow(/cannot move/);
    await transition(db, id, "Under review", { note: "relevant", mailId: "19abc" }, ME, TODAY);
    expect((await tender(db, id)).stage).toBe("Under review");
    expect((await audits(db)).at(-1)).toMatchObject({ actor: ME, action: "TRANSITION", pk: id, changes: { stage: { old: "New", new: "Under review" }, note: "relevant", mail_id: "19abc" } });
    const history = await tableRows(db, MARKETING_TABLES["mkt-tender-history"], { key: id });
    expect(history[0]).toMatchObject({ who: ME, what: "New → Under review", mail: "https://mail.google.com/mail/u/0/#all/19abc" });
  });
});

describe("tender sync (§7)", () => {
  const rows = [
    { source: "TenderTiger", source_id: "TT-1", client_name: "APDCL", nit_no: "NIT/1", last_submission_date: "2026-12-20", emd_amount: 100000, extraction: { emd_payment_mode: "BG", documents_required: ["PAN"] } },
    { source: "TenderTiger", source_id: "TT-2", client_name: "TCN", country: "Nigeria", stage: "Contract" },
  ];
  it("stores a tender once: a re-sync makes no duplicate (§13.1)", async () => {
    const db = await freshDb();
    expect(await syncTenders(db, rows, TODAY)).toMatchObject({ added: 2, changed: 0, same: 0, skipped: [] });
    expect(await syncTenders(db, rows, TODAY)).toMatchObject({ added: 0, changed: 0, same: 2 });
    const list = await tableRows(db, MARKETING_TABLES["mkt-tenders"], { key: TODAY });
    expect(list.map((r) => [r.client, r.market, r.stage, r.daysLeft, r.due])).toEqual([["APDCL", "Domestic", "New", 6, "Red"], ["TCN", "Export", "New", null, null]]);
    expect(String(list[0].tenderRef)).toMatch(/^TND-2026-\d{4}$/);
    expect((await tableRows(db, MARKETING_TABLES["mkt-export"], { key: TODAY })).map((r) => r.client)).toEqual(["TCN"]);
  });
  it("logs a changed field with old and new value, and skips a row without source and id", async () => {
    const db = await freshDb();
    await syncTenders(db, rows, TODAY);
    const out = await syncTenders(db, [{ ...rows[0], emd_amount: 120000 }, { source: "Nowhere", source_id: "x" }, { source: "GeM" }], TODAY);
    expect(out).toMatchObject({ added: 0, changed: 1, same: 0 });
    expect(out.skipped.map((s) => s.index)).toEqual([1, 2]);
    expect((await audits(db)).at(-1)).toMatchObject({ actor: "sync", action: "UPDATE", changes: { emd_amount: { old: 100000, new: 120000 } } });
    expect((await db.query("SELECT count(*)::int AS n FROM mkt_tender")).rows[0].n).toBe(2);
  });
});

describe("tender list (§5.1, R5)", () => {
  it("turns the day over with the IST date and recolours when the admin changes days_left_red (§13.2, §13.5)", async () => {
    const db = await freshDb();
    await newTender(db, { last_submission_date: "2026-12-24" });
    const due = async (key: string) => (await tableRows(db, MARKETING_TABLES["mkt-tenders"], { key }))[0];
    expect(await due("2026-12-14")).toMatchObject({ daysLeft: 10, due: "Amber" });
    expect(await due("2026-12-15")).toMatchObject({ daysLeft: 9, due: "Amber" });
    await expect(saveRules(db, { days_left_red: "abc" }, ME)).rejects.toThrow(/number/);
    expect(await saveRules(db, { days_left_red: "10" }, ME)).toMatchObject({ days_left_red: 10, days_left_amber: 15 });
    expect(await due("2026-12-14")).toMatchObject({ daysLeft: 10, due: "Red" });
    expect((await readRules(db)).days_left_red).toBe(10);
    expect((await audits(db, "settings"))[0]).toMatchObject({ actor: ME, changes: { days_left_red: { old: 7, new: 10 } } });
  });
  it("checks what is typed: lists, numbers, dates, the needed fields", async () => {
    const db = await freshDb();
    await expect(newTender(db, { source: "Bazaar" })).rejects.toThrow(/Source/);
    await expect(newTender(db, { source: "" })).rejects.toThrow(/Source is needed/);
    await expect(newTender(db, { emd_amount: "ten" })).rejects.toThrow(/EMD amount/);
    await expect(newTender(db, { last_submission_date: "31/12/2026" })).rejects.toThrow(/date/);
    const id = await newTender(db, { stage: "Contract", snapshot: "{}" }); // not register fields: ignored
    expect(await tender(db, id)).toMatchObject({ stage: "New", snapshot: null, created_by: ME, country: "India", currency: "INR" });
    expect(await saveRecord(db, T, id, { client_name: "WBSEDCL" }, ME, TODAY)).toBe(id); // nothing changed: nothing logged
    expect(await audits(db)).toHaveLength(1);
  });
});

describe("snapshot on submission (R4)", () => {
  it("keeps the submitted EMD; a later change shows only on the row (§13.4)", async () => {
    const db = await freshDb();
    const id = await newTender(db);
    await toStage(db, id, "Under review", "QR checked");
    await proposeBid(db, id, "Bid", "we qualify", ME, TODAY);
    const d = (await db.query("SELECT id::text AS id FROM mkt_bid_decision")).rows[0].id;
    await decideBid(db, d, "Approved", "", "md@example.com", TODAY);
    await toStage(db, id, "Costing");
    await transition(db, id, "Submitted", { mailId: "19sub" }, ME, TODAY);
    await saveRecord(db, T, id, { emd_amount: "75000" }, ME, TODAY);
    const t = await tender(db, id);
    expect(t).toMatchObject({ stage: "Submitted", emd_amount: 75000, submitted_on: TODAY, submission_mail_id: "19sub" });
    expect(t.snapshot).toMatchObject({ emd_amount: 50000, stage: "Submitted", submitted_on: TODAY });
    await toStage(db, id, "Price opened", "L1", "Order received");
    expect(await tender(db, id)).toMatchObject({ result: "L1", result_date: TODAY, order_received: true, snapshot: { emd_amount: 50000 } });
  });
});

describe("bid decision (§3.8, R9)", () => {
  it("is reached only through a proposal and the approver's decision", async () => {
    const db = await freshDb();
    const id = await newTender(db);
    await expect(proposeBid(db, id, "Bid", "early", ME, TODAY)).rejects.toThrow(/cannot take a bid proposal/);
    await toStage(db, id, "Under review", "QR checked");
    await expect(transition(db, id, "Bid proposed", {}, ME, TODAY)).rejects.toThrow(/bid proposal/);
    await expect(proposeBid(db, id, "Bid", " ", ME, TODAY)).rejects.toThrow(/reason/);
    await proposeBid(db, id, "No bid", "EMD too high", ME, TODAY);
    expect((await tender(db, id)).stage).toBe("Bid proposed");
    await expect(proposeBid(db, id, "Bid", "again", ME, TODAY)).rejects.toThrow(/already waiting/);
    await expect(transition(db, id, "Bid approved", {}, ME, TODAY)).rejects.toThrow(/bid proposal/);
    const d = (await db.query("SELECT id::text AS id FROM mkt_bid_decision")).rows[0].id;
    await decideBid(db, d, "Hold", "ask finance", "md@example.com", TODAY);
    expect((await tender(db, id)).stage).toBe("Bid proposed");
    await decideBid(db, d, "Approved", "agreed", "md@example.com", TODAY);
    expect((await tender(db, id)).stage).toBe("No bid");
    await expect(decideBid(db, d, "Rejected", "", "md@example.com", TODAY)).rejects.toThrow(/not waiting/);
    expect((await db.query("SELECT decision, decided_by, note FROM mkt_bid_decision")).rows[0]).toMatchObject({ decision: "Approved", decided_by: "md@example.com", note: "agreed" });
  });
  it("a rejected proposal leaves the tender at Bid proposed, open for a fresh proposal", async () => {
    const db = await freshDb();
    const id = await newTender(db);
    await toStage(db, id, "Under review", "QR checked");
    await proposeBid(db, id, "Bid", "first", ME, TODAY);
    await decideBid(db, (await db.query("SELECT id::text AS id FROM mkt_bid_decision")).rows[0].id, "Rejected", "rework", "md@example.com", TODAY);
    expect((await tender(db, id)).stage).toBe("Bid proposed");
    await proposeBid(db, id, "Bid", "second", ME, TODAY);
    expect((await db.query("SELECT count(*)::int AS n FROM mkt_bid_decision")).rows[0].n).toBe(2);
  });
});

describe("performance certificates (R7)", () => {
  it("goes with a bid only when Verified with verifier and date (§13.3)", async () => {
    const db = await freshDb();
    const id = await newTender(db);
    await addCert(db, "cert-1", 1);
    await expect(attachCertificate(db, id, "1", ME)).rejects.toThrow(/Only a certificate verified/);
    await saveRecord(db, REGISTERS.cert, "cert-1", { verification_status: "Verification sent", received_via: "Email", source_mail_id: "19cert" }, ME, TODAY);
    await expect(attachCertificate(db, id, "1", ME)).rejects.toThrow(/Only a certificate verified/);
    await expect(saveRecord(db, REGISTERS.cert, "cert-1", { verification_status: "Verified" }, ME, TODAY)).rejects.toThrow(/how it was verified/);
    await saveRecord(db, REGISTERS.cert, "cert-1", { verification_status: "Verified", verification_method: "Phone call to the issuing officer" }, ME, TODAY);
    expect((await tableRows(db, MARKETING_TABLES["mkt-certificates"]))[0]).toMatchObject({ serial: 1, status: "Verified", verifiedBy: ME, verifiedOn: TODAY, mail: "https://mail.google.com/mail/u/0/#all/19cert" });
    await attachCertificate(db, id, "1", ME);
    await attachCertificate(db, id, "1", ME); // again: still one
    expect(await tableRows(db, MARKETING_TABLES["mkt-tender-certs"], { key: id })).toHaveLength(1);
    await expect(attachCertificate(db, id, "99", ME)).rejects.toThrow(/No certificate/);
    // back from Verified: the verifier and date go, and it can no longer be attached
    await saveRecord(db, REGISTERS.cert, "cert-1", { verification_status: "Rejected" }, ME, TODAY);
    expect((await db.query("SELECT verified_by, verified_on FROM mkt_cert_verification")).rows[0]).toEqual({ verified_by: null, verified_on: null });
  });
  it("the database itself refuses a Verified row without verifier, date and method", async () => {
    const db = await freshDb();
    await expect(db.query("INSERT INTO mkt_cert_verification (certificate_id, verification_status) VALUES ('x', 'Verified')")).rejects.toThrow(/mkt_cert_verified_needs_proof/);
    await expect(db.query("INSERT INTO mkt_cert_verification (certificate_id, verification_status, verified_by) VALUES ('x', 'Verified', 'a')")).rejects.toThrow(/mkt_cert_verified_needs_proof/);
  });
  it("collection drive: one request per past supply without a certificate, made once; reminders fall due by the rule", async () => {
    const db = await freshDb();
    const supply = (id: string, party: string, po: string, bill: string) =>
      db.query(`INSERT INTO "SupplyHistory" (id, "updatedAt", "partyName", "partyRefNo", "itemSchedule", "saleBillNumber", "itemCode") VALUES ($1, now(), $2, $3, 'AB CABLE', $4, 'I1')`, [id, party, po, bill]);
    await supply("s1", "WBSEDCL", "PO-1", "B1");
    await supply("s2", "WBSEDCL", "PO-1", "B2"); // same PO, another bill: one request
    await supply("s3", "APDCL", "PO-9", "B3");
    await supply("s4", "TPDDL", "PO-5", "B4");
    await addCert(db, "cert-1", 1);
    await db.query(`INSERT INTO "_CertSupplyHistory" ("A", "B") VALUES ('cert-1', 's4')`); // already has a certificate
    expect(await createCertRequests(db, ME, "wbs")).toBe(1);
    expect(await createCertRequests(db, ME)).toBe(1);
    expect(await createCertRequests(db, ME)).toBe(0);
    const [apdcl] = (await db.query("SELECT id::text AS id FROM mkt_cert_request WHERE party_name = 'APDCL'")).rows;
    await saveRecord(db, REGISTERS["cert-request"], apdcl.id, { status: "Requested", requested_on: "2026-12-07", request_mail_id: "19req" }, ME, TODAY);
    const rows = await tableRows(db, MARKETING_TABLES["mkt-cert-requests"], { key: TODAY });
    expect(rows.map((r) => [r.party, r.partyRefNo, r.status, r.reminderDue])).toEqual([["APDCL", "PO-9", "Requested", true], ["WBSEDCL", "PO-1", "To request", false]]);
    expect((await tableRows(db, MARKETING_TABLES["mkt-cert-requests"], { key: "2026-12-13" }))[0].reminderDue).toBe(false);
  });
});

describe("Tender Status Sheet import (§8)", () => {
  it("reads both date forms, day first", () => {
    expect(sheetDay("31-Jul-2023")).toBe("2023-07-31");
    expect(sheetDay("31/07/2023")).toBe("2023-07-31");
    expect(sheetDay("05/06/2024 14:30:00")).toBe("2024-06-05");
    expect(sheetDay("31/02/2024")).toBeNull();
    expect(sheetDay("soon")).toBeNull();
  });
  const row = {
    Timestamp: "12/06/2024 10:15:00", "Tender For": "LASER", "Type of Tender": "Open", "Tender No / NIT No with Date": "NIT-77 dt 01/06/2024", "Name of Work / Item Description": "AB cable",
    "Total Quantity in Meter": "1,50,000", "Name of the Client": "WBSEDCL", "Last Date of Submission": "30-Jun-2024", "Tender Opening Date": "01/07/2024", "Cost of Tender / Tender Fee": "5000",
    "EMD Amount": "2,00,000", "Estimated Cost": "", "Bid Validity (in Days)": "180", "Contract Period in Days": "365", "Website Link": "https://example.com/t", "tender participated": "YES", "COSTING ATTACHED": "Yes",
  };
  it("maps the sheet's columns to the tender fields", () => {
    expect(statusSheetTender(row, "Project")).toEqual({
      stage: "Submitted",
      values: { source: "Project", source_id: "status-sheet:12/06/2024 10:15:00", company: "LASER", tender_type: "Open", nit_no: "NIT-77 dt 01/06/2024", work_description: "AB cable", quantity: 150000, unit: "m",
        client_name: "WBSEDCL", last_submission_date: "2024-06-30", opening_date: "2024-07-01", tender_fee: 5000, emd_amount: 200000, estimated_cost: null, bid_validity_days: 180, contract_period_days: 365,
        document_link: "https://example.com/t", costing_attached: true },
    });
    expect(statusSheetTender({ ...row, "tender participated": "No" }, "Project")?.stage).toBe("No bid");
    expect(statusSheetTender({ ...row, "tender participated": "" }, "Project")?.stage).toBe("New");
    expect(statusSheetTender({ ...row, Timestamp: "" }, "Project")).toBeNull();
  });
  it("imports once; a second import adds nothing and does not move a stage changed here", async () => {
    const db = await freshDb();
    expect(await importStatusSheet(db, [row, { ...row, Timestamp: "13/06/2024 09:00:00", "tender participated": "" }], "Project", TODAY)).toMatchObject({ added: 2 });
    expect((await db.query("SELECT stage FROM mkt_tender ORDER BY id")).rows.map((r) => r.stage)).toEqual(["Submitted", "New"]);
    await db.query("UPDATE mkt_tender SET stage = 'Price opened' WHERE stage = 'Submitted'");
    expect(await importStatusSheet(db, [row], "Project", TODAY)).toMatchObject({ added: 0, same: 1 });
    expect((await db.query("SELECT stage FROM mkt_tender ORDER BY id")).rows.map((r) => r.stage)).toEqual(["Price opened", "New"]);
  });
});

describe("lists", () => {
  it("are for signed-in readers only, with unique column keys", () => {
    for (const d of Object.values(MARKETING_TABLES)) {
      expect(d.roles, d.name).toEqual([]);
      expect(new Set(d.columns.map((c) => c.key)).size, d.name).toBe(d.columns.length);
    }
  });
  it("read empty registers without error", async () => {
    const db = await freshDb();
    for (const d of Object.values(MARKETING_TABLES)) if (!d.name.startsWith("mkt-awards")) expect(await tableRows(db, d, { key: "1" }), d.name).toEqual([]);
  });
});

describe("navigation (§2)", async () => {
  const { locate, sideFor, stages } = await import("../../lib/nav.ts");
  const { MARKETING_PAGES } = await import("../../lib/marketing/pages.ts");
  const { TABLES } = await import("../../lib/tables/defs.ts");
  it("puts Marketing before Enquiry, each page listed once", () => {
    expect(stages("kgp").map((s) => s.key).filter((k) => k === "marketing" || k === "enquiry")).toEqual(["marketing", "enquiry"]); // 0 Purchase and 0 Logistics came between (user, 16-Dec-26)
    expect(locate("kgp", "/marketing/tenders/12").stage?.key).toBe("marketing");
    expect(locate("kgp", "/flow/tenders").stage?.key).toBe("marketing");
    const side = sideFor("kgp", "/marketing")!.find((i) => i.label === "Marketing desk")!.children!.map((i) => i.path);
    expect(side).toEqual(["/marketing", ...MARKETING_PAGES.map((p) => `/marketing/${p.slug}`), "/marketing/rules"]);
    expect(new Set(side).size).toBe(side.length);
  });
  it("has a registered table and a known register behind every panel", () => {
    for (const p of MARKETING_PAGES)
      for (const panel of p.panels) {
        expect(TABLES, panel.table).toHaveProperty(panel.table);
        for (const r of [panel.edit, panel.add?.register]) if (r) expect(REGISTERS, r).toHaveProperty(r);
      }
  });
});

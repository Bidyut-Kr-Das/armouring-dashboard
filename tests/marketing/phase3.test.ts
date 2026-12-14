// Marketing module, phase 3 (docs/marketing/03-Developer-Guide.md §5.5-5.7, §9, §13.6): BG refund due, registration
// renewal, costing variance, money locked, and the hand-over to Enquiry and Contract with the same tender ref.
import { describe, expect, it, vi } from "vitest";
import { lockedMoney, stageCounts } from "../../lib/marketing/read.ts";
import { REGISTERS } from "../../lib/marketing/registers.ts";
import { createEnquiryFromTender, saveRecord, saveRules, transition } from "../../lib/marketing/write.ts";
import { MARKETING_TABLES } from "../../lib/tables/defs-marketing.ts";
import type { Db } from "../../lib/tender/sql.ts";
import { freshDb, ME, tableRows, tableStats, TODAY } from "./_db.ts";

vi.setConfig({ testTimeout: 60_000 });

const add = (db: Db, register: string, values: Record<string, unknown>) => saveRecord(db, REGISTERS[register], null, values, ME, TODAY);
const newTender = (db: Db, o: Record<string, unknown> = {}) => add(db, "tender", { source: "GeM", client_name: "WBSEDCL", nit_no: "NIT/7", last_submission_date: "2026-12-21", ...o });

describe("BG and EMD (§3.12, §5.5)", () => {
  it("lists a BG for refund application more than bg_refund_days after expiry, unless released; adds up what is locked", async () => {
    const db = await freshDb();
    // TODAY is 14-Dec-26: 17-Jun-26 is exactly 180 days back, 16-Jun-26 is 181.
    const at180 = await add(db, "bg", { bg_no: "BG-180", amount: "100", expiry_date: "2026-06-17", owner: "Nobo" });
    const at181 = await add(db, "bg", { bg_no: "BG-181", amount: "250", expiry_date: "2026-06-16", issue_date: "2025-06-16" });
    const released = await add(db, "bg", { bg_no: "BG-REL", amount: "400", expiry_date: "2025-01-01", released_on: "2026-01-10" });
    const live = await add(db, "bg", { bg_no: "BG-LIVE", amount: "50", expiry_date: "2027-03-31" });
    const rows = Object.fromEntries((await tableRows(db, MARKETING_TABLES["mkt-bg"], { key: TODAY })).map((r) => [r.id, r]));
    expect([at180, at181, released, live].map((id) => [rows[id].refundDue, rows[id].state])).toEqual([[false, "Expired, not released"], [true, "Expired, not released"], [false, "Released"], [false, "Live"]]);
    expect(rows[at181].year).toBe("2025");
    // The totals above the table: 100 + 250 + 400 + 50; all but the released 400; only BG-181 is past the 180 days.
    expect(await tableStats(db, MARKETING_TABLES["mkt-bg"], { key: TODAY })).toEqual({ BGs: 4, Amount: 800, "Amount not released": 400, "Refund application due": 1 });
    // §10: owner filter. The totals are of the filtered rows.
    expect(await tableStats(db, MARKETING_TABLES["mkt-bg"], { key: TODAY, "f.owner": "Nobo" })).toEqual({ BGs: 1, Amount: 100, "Amount not released": 100, "Refund application due": 0 });
    await saveRules(db, { bg_refund_days: "179" }, ME); // R5: the admin's number, no deploy
    expect((await tableRows(db, MARKETING_TABLES["mkt-bg"], { key: TODAY })).filter((r) => r.refundDue).map((r) => r.id).sort()).toEqual([at180, at181].sort());

    const t = await newTender(db);
    await add(db, "emd", { tender_id: t, mode: "Online", amount: "30", paid_on: "2024-05-01" });
    await add(db, "emd", { beneficiary: "APDCL", amount: "20", paid_on: "2021-02-01", written_off_in_erp: "on" });
    await add(db, "emd", { beneficiary: "TCN", amount: "70", paid_on: "2025-02-01", refunded_on: "2025-09-01" });
    expect((await tableRows(db, MARKETING_TABLES["mkt-emd"])).map((r) => [r.beneficiary, r.year, r.state])).toEqual([["APDCL", "2021", "Written off in ERP"], ["WBSEDCL", "2024", "Locked"], ["TCN", "2025", "Refunded"]]);
    expect(await tableStats(db, MARKETING_TABLES["mkt-emd"])).toEqual({ EMDs: 3, Amount: 120, "Amount not refunded": 50 });
    expect(await lockedMoney(db)).toEqual({ bg: 400, emd: 50 }); // 100 + 250 + 50 not released; 30 + 20 not refunded
    await expect(add(db, "bg", { amount: "1" })).rejects.toThrow(/BG no\. is needed/);
  });
});

describe("registrations (§3.13, §5.6)", () => {
  it("shows renewal due from reg_renewal_days before expiry", async () => {
    const db = await freshDb();
    const reg = (utility_name: string, valid_until: string) => add(db, "registration", { utility_name, registration_type: "Vendor", valid_until });
    await reg("A", "2027-01-13"); // 30 days left: the reminder day itself
    await reg("B", "2027-01-14"); // 31
    await reg("C", "2026-12-13"); // gone yesterday
    await add(db, "registration", { utility_name: "D" });
    const state = async () => (await tableRows(db, MARKETING_TABLES["mkt-registrations"], { key: TODAY, sort: "utility", dir: "asc" })).map((r) => [r.utility, r.daysLeft, r.state]).sort();
    expect(await state()).toEqual([["A", 30, "Renewal due"], ["B", 31, "Valid"], ["C", -1, "Expired"], ["D", null, null]]);
    await saveRules(db, { reg_renewal_days: "31" }, ME);
    expect((await state())[1]).toEqual(["B", 31, "Renewal due"]);
  });
});

describe("costing check (§3.9, §5.7)", () => {
  it("flags drum or inspection cost more than cost_variance_pct away from the standard", async () => {
    const db = await freshDb();
    const check = async (o: Record<string, string>) => add(db, "costing", { tender_id: await newTender(db), ...o });
    const exact = await check({ drum_cost_quoted: "1100", drum_cost_standard: "1000" }); // 10% exactly: not above
    const over = await check({ drum_cost_quoted: "1101", drum_cost_standard: "1000" }); // 10.1%
    const under = await check({ drum_cost_quoted: "1000", drum_cost_standard: "1000", inspection_cost_quoted: "445", inspection_cost_standard: "500" }); // inspection 11% below
    const noStandard = await check({ drum_cost_quoted: "900", drum_cost_standard: "0", inspection_cost_quoted: "10" });
    const hair = await check({ drum_cost_quoted: "1100.04", drum_cost_standard: "1000" }); // 10.004%: shown as 10, still above
    const rows = Object.fromEntries((await tableRows(db, MARKETING_TABLES["mkt-costing"], { key: TODAY })).map((r) => [r.id, r]));
    expect([exact, over, under, noStandard, hair].map((id) => [rows[id].drumVariancePct, rows[id].inspectionVariancePct, rows[id].varianceFlag])).toEqual([[10, null, false], [10.1, null, true], [0, 11, true], [null, null, false], [10, null, true]]);
    await saveRules(db, { cost_variance_pct: "9.5" }, ME);
    expect((await tableRows(db, MARKETING_TABLES["mkt-costing"], { key: TODAY })).find((r) => r.id === exact)?.varianceFlag).toBe(true);
    const t = (await db.query("SELECT tender_id::text AS id FROM mkt_costing_check WHERE id::text = $1", [over])).rows[0].id;
    expect(await tableRows(db, MARKETING_TABLES["mkt-costing"], { key: t })).toHaveLength(1); // the tender's own page
    await expect(add(db, "costing", { tender_id: t })).rejects.toThrow(); // one check per tender
  });
});

describe("hand-over (§9, §13.6)", () => {
  it("makes one enquiry with the same tender ref from a bid-approved tender, and keeps the contract no. on the move to Contract", async () => {
    const db = await freshDb();
    const id = await newTender(db, { work_description: "11 kV AB cable", quantity: "5000", unit: "m" });
    await expect(createEnquiryFromTender(db, id, ME)).rejects.toThrow(/bid must be approved/);
    await db.query("UPDATE mkt_tender SET stage = 'Bid approved' WHERE id::text = $1", [id]);
    const docket = await createEnquiryFromTender(db, id, ME);
    const t = async () => (await db.query("SELECT tender_ref, docket_no, contract_ref, stage FROM mkt_tender WHERE id::text = $1", [id])).rows[0];
    const enquiries = (await db.query("SELECT docket_no, tender_docket_no_mkt, party_name, enquiry_tender_no, due_date::text AS due_date, email_subject, master FROM enquiry")).rows;
    expect(enquiries).toEqual([{ docket_no: docket, tender_docket_no_mkt: (await t()).tender_ref, party_name: "WBSEDCL", enquiry_tender_no: "NIT/7", due_date: "2026-12-21", email_subject: "11 kV AB cable · 5000 m", master: "dashboard" }]);
    expect((await t()).docket_no).toBe(docket);
    await expect(createEnquiryFromTender(db, id, ME)).rejects.toThrow(/already has enquiry/);
    expect((await db.query("SELECT count(*)::int AS n FROM enquiry")).rows[0].n).toBe(1);

    await db.query("UPDATE mkt_tender SET stage = 'Order received' WHERE id::text = $1", [id]);
    await expect(transition(db, id, "Contract", {}, ME, TODAY)).rejects.toThrow(/sales contract no\. is needed/);
    await transition(db, id, "Contract", { contractRef: " SC/26-27/0412 " }, ME, TODAY);
    expect(await t()).toMatchObject({ stage: "Contract", contract_ref: "SC/26-27/0412", docket_no: docket });
    expect((await db.query("SELECT changes FROM audit_log WHERE table_name = 'mkt_tender' AND action = 'TRANSITION' ORDER BY id DESC LIMIT 1")).rows[0].changes).toMatchObject({ contract_ref: { old: null, new: "SC/26-27/0412" } });
    await newTender(db);
    expect(await stageCounts(db)).toEqual([{ stage: "New", n: 1 }, { stage: "Contract", n: 1 }]);
  });
});

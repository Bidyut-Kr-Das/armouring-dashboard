import { PGlite } from "@electric-sql/pglite";
import { beforeAll, expect, it } from "vitest";
import { applyTenderAllocationPlan, createTenderAllocationPlan, planAllocation, readOrderParties, type TenderAllocationRow } from "../../lib/tender/allocation.ts";
import type { Db } from "../../lib/tender/sql.ts";
import { schemaSql } from "./_schema.ts";

// The allocation rule (Puja, 17-Dec-26): a party that has given us an order goes to Pritikana; any other party stays with who has it; a new one in turn.
let pg: PGlite, db: Db;
const enquiry = async (docket: string, party: string, to: string | null, date = "2026-12-01", holder = "PUJA AGARWAL", quotation: string | null = null) => {
  await pg.query(`INSERT INTO enquiry (docket_no, party_name, enquiry_date, quotation_no) VALUES ($1, $2, $3, $4)`, [docket, party, date, quotation]);
  await pg.query(`INSERT INTO "SmartsheetTender" (id, "updatedAt", "docketNumber", "accountHolder", "allocatedTo") VALUES ($1, now(), $1, $2, $3)`, [docket, holder, to]);
};
const who = async () => Object.fromEntries((await pg.query<{ d: string; a: string }>(`SELECT "docketNumber" AS d, "allocatedTo" AS a FROM "SmartsheetTender"`)).rows.map((r) => [r.d, r.a]));
const run = async () => applyTenderAllocationPlan(db, await createTenderAllocationPlan(null, db), "test");

beforeAll(async () => {
  pg = new PGlite();
  await pg.exec(schemaSql());
  db = pg as unknown as Db;
  await pg.exec(`INSERT INTO tender_assignee (name) VALUES ('AKASH'), ('PRITIKANA'), ('RITWICK'), ('TASHMITA') ON CONFLICT DO NOTHING`);
  const snap = (key: string, tab: string, n: number, data: object) => pg.query(`INSERT INTO sheet_snapshot (sheet_key, tab_name, row_no, data) VALUES ($1, $2, $3, $4)`, [key, tab, n, JSON.stringify(data)]);
  await snap("SC_MC_IC", "SC REPORT", 1, { "Customer Name": "CESC LIMITED" });
  await snap("SC_MC_IC", "SC REPORT", 2, { "Customer Name": "LASER POWER & INFRA LTD." });
  await snap("TENDER_DUMP", "CONT DUMP", 1, { CONTRACT_NO: "S1", QUOTATION_NO: "LQ-1" });
  await snap("TENDER_DUMP", "QTN DUMP", 1, { QUOTATION_NO: "LQ-1", CLIENT: "Jakson Ltd" });
  await snap("TENDER_DUMP", "QTN DUMP", 2, { QUOTATION_NO: "LQ-2", CLIENT: "Never Ordered", CONTRACT_NO: "0" });
  await enquiry("E1", "CESC Ltd.", "RITWICK, AKASH");
  await enquiry("E2", "JAKSON LIMITED", null);
  await enquiry("E3", "CESC LIMITED", "ANISH KUKREJA"); // put by hand: kept
  await enquiry("E4", "CESC LIMITED", "AKASH", "2026-12-01", "ANIRUDDHA BANERJEE"); // another account holder: not touched
  await enquiry("E5", "VIKRAN ENGINEERING", "TASHMITA");
  await enquiry("E6", "VIKRAN ENGINEERING PVT LTD", "TASHMITA");
  await enquiry("E7", "VIKRAN ENGINEERING", "AKASH");
  await enquiry("E8", "Vikran Engineering Private Limited", null);
  await enquiry("E9", "NEW PARTY ONE", null);
  await enquiry("F1", "NEW PARTY TWO", null);
  await enquiry("F2", "NEW PARTY ONE", null);
  await enquiry("F3", "WON QUOTE PARTY", "AKASH", "2026-12-01", "SK TOUHID ALAM", "lq-1");
}, 60_000);

it("knows the parties whose order has come, not our own company", async () => {
  expect([...(await readOrderParties(db))].sort()).toEqual(["cesc", "jakson", "won quote party"]);
});

it("gives order parties to Pritikana, other parties to who has them, new ones in turn; the second run changes nothing", async () => {
  const r = await run();
  expect(await who()).toEqual({ E1: "PRITIKANA", E2: "PRITIKANA", E3: "ANISH KUKREJA", E4: "AKASH", E5: "TASHMITA", E6: "TASHMITA", E7: "AKASH", E8: "TASHMITA",
    E9: "AKASH", F1: "PRITIKANA", F2: "AKASH", F3: "PRITIKANA" });
  expect(r.totalUpdated).toBe(7);
  const log = (await pg.query<{ pk: string; changes: { allocatedTo: { old: string | null } } }>(`SELECT pk, changes FROM audit_log WHERE pk = 'E1'`)).rows;
  expect(log[0].changes.allocatedTo.old).toBe("RITWICK, AKASH");
  expect((await run()).totalUpdated).toBe(0);
});

it("puts back what laser-tender's copy changed without logging it again, and gives a new docket it allocated to who has the party", async () => {
  await pg.exec(`UPDATE "SmartsheetTender" SET "allocatedTo" = 'RITWICK' WHERE id IN ('E1', 'E8')`);
  await enquiry("G1", "VIKRAN ENGINEERING", "RITWICK", "2026-12-19");
  await enquiry("G2", "NEW PARTY THREE", "RITWICK", "2026-12-19");
  const before = (await pg.query(`SELECT 1 FROM audit_log`)).rows.length;
  await run();
  expect(await who()).toMatchObject({ E1: "PRITIKANA", E8: "TASHMITA", G1: "TASHMITA", G2: "RITWICK" });
  expect((await pg.query(`SELECT 1 FROM audit_log`)).rows.length).toBe(before + 1);
  expect((await run()).totalUpdated).toBe(0);
});

it("never changes what a person chose here, except for an order party", () => {
  const row = (id: string, party: string, to: string | null, x: Partial<TenderAllocationRow> = {}): TenderAllocationRow => ({ id, docketNumber: id, accountHolder: "PUJA AGARWAL", tenderPurchase: "Tender", allocatedTo: to, party, date: "2026-12-20", ...x });
  const plan = planAllocation([row("1", "a", "AKASH"), row("2", "a", "AKASH"), row("3", "a", "RITWICK", { byHand: true }), row("4", "b", "RITWICK", { byHand: true })], 0, ["AKASH", "PRITIKANA", "RITWICK"], new Set(["b"]));
  expect(plan.rows.map((r) => [r.docketNumber, r.after.allocatedTo, r.reason])).toContainEqual(["4", "PRITIKANA", "order"]);
  expect(plan.rows.find((r) => r.docketNumber === "3")).toBeUndefined();
});

it("never allocates a government utility / Laser Tender enquiry (Puja, 21-Dec-26)", () => {
  const row = (id: string, tenderPurchase: string | null, category: string | null = null): TenderAllocationRow =>
    ({ id, docketNumber: id, accountHolder: "PUJA AGARWAL", tenderPurchase, category, allocatedTo: null, party: "jakson", date: "2026-12-21" });
  const plan = planAllocation([row("L1", "Laser Tender"), row("L2", null, " LASER  TENDER "), row("P1", "Purchase")], 0, ["AKASH", "RITWICK"], new Set(["jakson"]));
  expect(plan.rows.map((r) => r.id)).toEqual(["P1"]);
});

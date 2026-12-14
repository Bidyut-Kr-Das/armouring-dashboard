// PGlite with the Distribution Projects migrations as written (so the tests also prove the SQL runs) and a users table.
import fs from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import type { Prisma } from "../../lib/generated/prisma/client.ts";
import type { DistDb } from "../../lib/dist/store.ts";
import type { QueryEnv } from "../../lib/tables/query.ts";

const mig = (name: string) => fs.readFileSync(new URL(`../../prisma/migrations/${name}/migration.sql`, import.meta.url), "utf8");
const USERS = `CREATE TABLE users (id text PRIMARY KEY, email text UNIQUE NOT NULL, name text, role text NOT NULL DEFAULT 'viewer', CONSTRAINT users_role_check CHECK (role IN ('viewer', 'admin')));`;

let pglite: PGlite | undefined;
/** One PGlite per file, schema reset per call. */
export async function freshDb(): Promise<DistDb & { pg: PGlite; env: QueryEnv }> {
  const pg = (pglite ??= new PGlite());
  await pg.exec("DROP SCHEMA public CASCADE; CREATE SCHEMA public;" + USERS + mig("20261214160000_dist_projects") + mig("20261214160100_dist_roles") + mig("20261214190000_dist_rules_seed"));
  const db = {
    $queryRaw: <T>(q: Prisma.Sql) => pg.query(q.text, q.values as unknown[]).then((r) => r.rows as T),
    $executeRaw: (q: Prisma.Sql) => pg.query(q.text, q.values as unknown[]).then((r) => r.affectedRows ?? 0),
  };
  return { ...db, pg, env: { client: db, since: new Date(0) } };
}

/** A small, made-up extract (test data only): two projects, bills, receipts, retention, contractors, material, locations. */
export const EXTRACT = {
  source: "test",
  tables: {
    dist_project: [
      { id: "P1", name: "Project One", state: "Bihar", category: "RDSS", client: "Utility A", loaValue: 50_00_00_000, status: "Running" },
      { id: "P2", name: "Project Two", state: "Assam", category: "", client: "Utility B", loaValue: 20_00_00_000 },
    ],
    dist_contractor: [{ id: "C1", name: "Contractor One", withMaterial: true }, { id: "C2", name: "Contractor Two", withMaterial: false }],
    dist_location: [
      { id: "L1", projectId: "P1", locCode: "LOC-1", village: "V1", surveyDone: true, jmrDone: true, physicallyClosed: true, supervisor: "S One" },
      { id: "L2", projectId: "P1", locCode: "LOC-2", village: "V2", surveyDone: false, jmrDone: true, physicallyClosed: false, supervisor: "" },
      { id: "L3", projectId: "P1", locCode: "LOC-3", surveyDone: false, jmrDone: false, physicallyClosed: false },
      { id: "L4", projectId: "P1", locCode: "LOC-4", surveyDone: true, jmrDone: false, physicallyClosed: false, supervisor: "S Two" },
    ],
    dist_boq_item: [
      { id: "Q1", projectId: "P1", itemCode: "I1", item: "Item one", boqQty: 19.42, unit: "NO", saleRate: 1000 },
      { id: "Q2", projectId: "P1", itemCode: "I2", item: "Item two", boqQty: 10, unit: "KM" },
    ],
    dist_po_line: [{ id: "O1", projectId: "P1", itemCode: "I1", orderedQty: 4.03, poNo: "PO-1", poDate: "2026-09-01" }],
    dist_issue: [{ id: "S1", projectId: "P1", itemCode: "I2", issuedQty: 12, issueValue: 6_00_000, date: "2026-10-01" }],
    dist_consumption: [
      { id: "U1", projectId: "P1", contractorId: "C1", itemCode: "I2", consumedQty: 5, date: "2026-10-17" },
      { id: "U2", projectId: "P1", contractorId: "C1", itemCode: "I1", consumedQty: 3312, date: "2026-10-17" },
    ],
    dist_bill: [
      { billNo: "B-1", projectId: "P1", billDate: "2023-04-03", partyBillNo: "NOT MENTIONED", type: "RA", amount: 10_00_00_000, allocated: 4_00_00_000, balance: 6_00_00_000 },
      { billNo: "B-2", projectId: "P1", billDate: "2026-10-01", partyBillNo: "PB/2", type: "Supply", amount: 5_00_00_000, allocated: 5_00_00_000, balance: 0 },
      { billNo: "B-3", projectId: "P2", billDate: "2026-09-15", type: "PV", amount: 2_00_00_000, allocated: 0, balance: 2_00_00_000 },
    ],
    dist_receipt: [
      { id: "R1", projectId: "P1", date: "2026-10-05", amount: 9_50_00_000, refNo: "UTR1" },
      { id: "R2", projectId: "P2", client: "Utility B", date: "2026-09-20", amount: 1_00_00_000 },
    ],
    dist_allocation: [{ id: "A1", receiptId: "R1", billNo: "B-1", amount: 4_00_00_000 }, { id: "A2", receiptId: "R1", billNo: "B-2", amount: 5_00_00_000 }],
    dist_note: [{ id: "N1", billNo: "B-1", kind: "CN", amount: 10_00_000, date: "2026-08-01" }, { id: "N2", billNo: "B-3", kind: "PV-DN", amount: 20_00_000, date: "2026-09-16" }],
    dist_jv: [{ id: "J1", projectId: "P1", kind: "P JV", amount: 30_00_000 }, { id: "J2", projectId: "P1", kind: "NP JV", amount: 5_00_000 }],
    dist_retention: [
      { id: "T1", billNo: "B-1", kind: "Interim", amount: 50_00_000, claimableFrom: "2026-01-01" },
      { id: "T2", billNo: "B-1", kind: "Final", amount: 25_00_000 },
      { id: "T3", billNo: "B-2", kind: "Erection-Final", amount: 10_00_000, claimableFrom: "2026-01-01", claimedOn: "2026-02-01", releasedOn: "2026-03-01" },
    ],
    dist_contractor_bill: [
      { id: "CB1", contractorId: "C1", projectId: "P1", billNo: "CB/1", itemCode: "I1", qty: 14308, amount: 2_70_33_000 },
      { id: "CB2", contractorId: "C2", projectId: "P1", amount: 2_43_00_000 },
    ],
    dist_contractor_payment: [{ id: "CP1", contractorId: "C1", projectId: "P1", date: "2026-10-02", amount: 2_00_00_000 }, { id: "CP2", contractorId: "C2", projectId: "P1", amount: 2_68_50_000 }],
    dist_fund_allocation: [{ id: "F1", adviceNo: "ADV-1", projectId: "P1", amount: 40_00_000, status: "running" }],
  },
};

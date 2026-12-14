// PGlite with the tables the Marketing module touches: the laser-tender copies (audit_log, "SupplyHistory",
// performance_certificates), settings, and the marketing migrations themselves, as written (they are applied nowhere else).
import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import type { Prisma } from "../../lib/generated/prisma/client.ts";
import type { TableDef } from "../../lib/tables/defs.ts";
import { parseTableParams } from "../../lib/tables/params.ts";
import { fetchRows } from "../../lib/tables/query.ts";
import type { Db } from "../../lib/tender/sql.ts";
import { schemaSql } from "../tender/_schema.ts";

const migration = (dir: string) => fs.readFileSync(path.join(process.cwd(), "prisma", "migrations", dir, "migration.sql"), "utf8");
const MARKETING = fs.readdirSync(path.join(process.cwd(), "prisma", "migrations")).filter((d) => /_marketing/.test(d)).sort();
const SETTINGS = `CREATE TABLE settings (key TEXT PRIMARY KEY, value JSONB NOT NULL, description TEXT, updated_by TEXT, updated_at TIMESTAMPTZ NOT NULL DEFAULT now());`;

let pglite: PGlite | undefined;
/** One PGlite for the file, schema rebuilt per test. */
export async function freshDb(): Promise<Db> {
  pglite ??= new PGlite();
  await pglite.exec("DROP SCHEMA public CASCADE; CREATE SCHEMA public;" + schemaSql() + SETTINGS + MARKETING.map(migration).join("\n"));
  return pglite as unknown as Db;
}

/** One page of a shared table (lib/tables) read from PGlite, as /api/tables would give it. */
async function tablePage(db: Db, def: TableDef, params: Record<string, string> = {}) {
  const client = { $queryRaw: async <T>(q: Prisma.Sql) => (await db.query(q.text, q.values as unknown[])).rows as T };
  return fetchRows(def, parseTableParams(def, new URLSearchParams({ machine: "FLOW", size: "100", ...params })), { client, since: new Date(0) });
}
export const tableRows = async (db: Db, def: TableDef, params: Record<string, string> = {}) => (await tablePage(db, def, params)).rows;
/** The totals above a table (the def's `stats`), by label; they follow the column filters. */
export const tableStats = async (db: Db, def: TableDef, params: Record<string, string> = {}) => Object.fromEntries(((await tablePage(db, def, params)).stats ?? []).map((s) => [s.label, s.value]));

export const ME = "tester@example.com";
export const TODAY = "2026-12-14";

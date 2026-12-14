// Distribution Projects in the database: storing an extract (lib/dist/import.ts) and the sync log. SQL through the two
// calls every client has ($queryRaw / $executeRaw), so the same code runs on Neon and on PGlite in the tests.
import { Prisma } from "../generated/prisma/client.ts";
import { normalise, SPECS, type Col, type Extract, type Spec, type Value } from "./import.ts";

export type DistDb = { $queryRaw<T = unknown>(q: Prisma.Sql): Promise<T>; $executeRaw(q: Prisma.Sql): Promise<number> };

const id = (s: string) => Prisma.raw(`"${s}"`); // identifiers come only from SPECS
const CAST: Record<Col["kind"], string> = { text: "text", num: "float8", money: "numeric", day: "date", bool: "boolean" };
const cell = (col: Col, v: Value) => Prisma.sql`${v}::${Prisma.raw(CAST[col.kind])}`;

/** Insert or update by key, source columns only: the website's own columns of the row stay as they are. */
async function upsert(db: DistDb, s: Spec, rows: Record<string, Value>[]) {
  const cols = Prisma.join(s.cols.map((c) => id(c.col)));
  const set = Prisma.join(s.cols.slice(1).map((c) => Prisma.sql`${id(c.col)} = EXCLUDED.${id(c.col)}`));
  const size = Math.floor(20_000 / s.cols.length); // bound values per statement
  for (let i = 0; i < rows.length; i += size) {
    const values = Prisma.join(rows.slice(i, i + size).map((r) => Prisma.sql`(${Prisma.join(s.cols.map((c) => cell(c, r[c.col])))})`));
    await db.$executeRaw(Prisma.sql`INSERT INTO ${id(s.table)} (${cols}) VALUES ${values} ON CONFLICT (${id(s.key)}) DO UPDATE SET ${set}`);
  }
}

export type TableResult = { table: string; ok: boolean; rows: number; note: string | null };

/**
 * Stores an extract table by table and logs each in dist_sync_run. A table that fails keeps its last good rows and the
 * others go on. Bills of a project the website does not have are left out and listed (never a bill without its project).
 * shortcut: a table is not stored in one transaction, so a failure part-way leaves the rows already upserted (true
 * source rows) and skips the removal; wrap in a transaction if a half-stored table ever misleads.
 */
export async function importExtract(db: DistDb, extract: Extract): Promise<TableResult[]> {
  const source = String(extract.source ?? "").trim() || "unknown";
  const results: TableResult[] = [];
  for (const s of SPECS) {
    if (!Object.hasOwn(extract.tables ?? {}, s.table)) continue;
    let res: TableResult;
    try {
      const { rows, skipped } = normalise(s, extract.tables[s.table]);
      let keep = rows;
      if (s.table === "dist_bill") {
        const have = new Set((await db.$queryRaw<{ id: string }[]>(Prisma.sql`SELECT id FROM dist_project`)).map((p) => p.id));
        keep = rows.filter((r) => have.has(String(r.project_id)) || void skipped.push(`${r.bill_no}: project ${r.project_id} is not in dist_project`));
      }
      await upsert(db, s, keep);
      if (s.prune && !extract.partial) await db.$executeRaw(Prisma.sql`DELETE FROM ${id(s.table)} WHERE ${id(s.key)} <> ALL(${keep.map((r) => String(r[s.key]))}::text[])`);
      res = { table: s.table, ok: true, rows: keep.length, note: skipped.length ? `${skipped.length} left out: ${skipped.slice(0, 20).join("; ")}${skipped.length > 20 ? "; …" : ""}` : null };
    } catch (e) {
      res = { table: s.table, ok: false, rows: 0, note: (e as Error).message.slice(0, 500) };
    }
    await db.$executeRaw(Prisma.sql`INSERT INTO dist_sync_run (source, tbl, rows, ok, note) VALUES (${source}, ${res.table}, ${res.rows}, ${res.ok}, ${res.note})`);
    results.push(res);
  }
  return results;
}

/** Guide section 7: data older than this is shown with a warning, as Club & Run. */
export const STALE_HOURS = 18;
export type Freshness = { table: string; at: Date | null };

/** The last good import of each of these source tables; `at: null` = never loaded (not connected). */
export async function freshness(db: DistDb, tables: readonly string[]): Promise<Freshness[]> {
  const rows = await db.$queryRaw<{ tbl: string; at: Date }[]>(Prisma.sql`SELECT tbl, max(at) AS at FROM dist_sync_run WHERE ok AND tbl = ANY(${[...tables]}::text[]) GROUP BY tbl`);
  return tables.map((t) => ({ table: t, at: rows.find((r) => r.tbl === t)?.at ?? null }));
}

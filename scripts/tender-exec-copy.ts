// npm run tender-exec:copy – copy the tender executive dashboard's database into this app's database (migration
// 20261218220000_tender_executive), exactly, as scripts/tender-copy.ts does for laser-tender.
// Runs on the office LAN (the source is 192.168.1.190), needs pg_dump and psql (PostgreSQL 17+ client) on PATH:
//   node scripts/tender-exec-copy.ts            copy, then check
//   node scripts/tender-exec-copy.ts --check    only compare row counts and checksums
// Env: TENDER_EXECUTIVE_DATABASE_URL (source, read-only use; else derived as lib/tender/sync/supply-history.ts does) and
// DATABASE_URL (this app; Neon direct host is derived).
//
// Each run replaces the tables as a whole in ONE transaction (truncate + COPY + sequence values). Once people work on the
// tender desk here (settings tender_exec_copy_disabled = true) it refuses to run. Never copied: its users, oauth and
// credentials tables, and the GeM portal logins of tender_status_table (blanked in the same transaction).
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { supplySourceUrl } from "../lib/tender/sync/supply-history.ts";

for (const f of [".env.local", ".env"]) {
  try {
    process.loadEnvFile(f);
  } catch {}
}

/** The tables of migration 20261218220000_tender_executive, parents first. */
export const TENDER_EXEC_TABLES = [
  "files", "tender_status_table", "utility_mappings", "tender_merged", "Tender", "activity_logs", "column_mappings", "column_groups",
  "column_indices", "ExlusionKeywords", "associations", "tender_associations", "reportings", "evaluations", "ai_feedback",
  "CostingSheetDetails", "tender_files", "supply_docs", "Items", "EmdDetailsBG", "emd_details_cash", "emd_merged",
  "_EmdMergedToTenderMerged", "Bom", "type_tests", "sop_responsibilities", "sop_daily_logs", "Railways", "saved_filters",
];
/** Login columns never brought (STANDING RULE in lib/flow/sources/tender-dashboard.ts: its passwords are never read). */
const SECRET = ["userId", "password", "mobileNo", "profilePassword", "dscName", "dscPassword"];
const BLANK = `UPDATE public.tender_status_table SET ${SECRET.map((c) => `"${c}" = NULL`).join(", ")}`;

const src = supplySourceUrl();
const dst = (process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL)?.replace("-pooler.", ".");
if (!dst) throw new Error("DATABASE_URL must be set");

const q = (t: string) => `public."${t}"`;
function run(cmd: string, args: string[], input?: string): string {
  const r = spawnSync(cmd, args, { input, encoding: "utf8", maxBuffer: 1 << 30, env: { ...process.env, PGTZ: "UTC", PGDATESTYLE: "ISO" } });
  if (r.error) throw r.error;
  if (r.status !== 0) throw new Error(`${cmd} failed (${r.status}): ${r.stderr.trim()}`);
  return r.stdout;
}
const psql = (url: string, sql: string) => run("psql", [url, "-X", "-At", "-v", "ON_ERROR_STOP=1"], sql);

const disabled = psql(dst, "SELECT value::text FROM settings WHERE key = 'tender_exec_copy_disabled'").trim();
if (!process.argv.includes("--check") && disabled && disabled !== "false" && disabled !== "null") {
  console.error(`tender-exec:copy is disabled (settings tender_exec_copy_disabled = ${disabled}): people edit the tender desk here now. Nothing copied.`);
  process.exit(1);
}

/** Row count and an order-free checksum per table, by column name (to_jsonb: our column order differs); tender_status_table without its logins. */
function fingerprint(url: string): Map<string, string> {
  const sql = TENDER_EXEC_TABLES.map((t) =>
    t === "tender_status_table"
      ? `SELECT '${t}', count(*), coalesce(sum(hashtextextended(jsonb_build_array(x.id, x.state, x.website, x.type)::text, 0)), 0) FROM ${q(t)} x;`
      : `SELECT '${t}', count(*), coalesce(sum(hashtextextended(to_jsonb(x)::text, 0)), 0) FROM ${q(t)} x;`,
  ).join("\n");
  return new Map(psql(url, sql).trim().split("\n").map((l) => { const [k, ...v] = l.split("|"); return [k, v.join(" ")]; }));
}

function check(): boolean {
  const a = fingerprint(src), b = fingerprint(dst!);
  let ok = true;
  for (const [k, v] of a) {
    const same = b.get(k) === v;
    ok &&= same;
    console.log(`${same ? "ok  " : "DIFF"} ${k.padEnd(26)} source ${v}${same ? "" : `   here ${b.get(k)}`}`);
  }
  return ok;
}

if (!process.argv.includes("--check")) {
  const t0 = Date.now();
  // Whole dump to a file first, so a dump that breaks half-way is never loaded. Owned sequences come with their tables.
  const file = join(mkdtempSync(join(tmpdir(), "tender-exec-copy-")), "data.sql");
  run("pg_dump", ["--data-only", "--no-owner", "--no-privileges", "--file", file, ...TENDER_EXEC_TABLES.flatMap((t) => ["--table", q(t)]), src]);
  // Truncate, COPY and blank the logins in one transaction (-1, stop on the first error): a failure rolls everything back.
  run("psql", [dst, "-X", "-q", "-v", "ON_ERROR_STOP=1", "-1", "-c", `TRUNCATE ${TENDER_EXEC_TABLES.map(q).join(", ")}`, "-f", file, "-c", BLANK]);
  rmSync(file);
  console.log(`copied in ${Math.round((Date.now() - t0) / 1000)} s`);
}
const ok = check();
console.log(ok ? "All tables match the source." : "Some tables differ from the source (see DIFF lines).");
process.exit(ok ? 0 : 1);

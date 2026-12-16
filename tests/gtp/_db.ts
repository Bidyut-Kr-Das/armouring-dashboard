// PGlite with the GTP migration as written (so the tests also prove the SQL runs).
import fs from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import type { Prisma } from "../../lib/generated/prisma/client.ts";
import type { QueryEnv } from "../../lib/tables/query.ts";

export const GTP_MIGRATION = fs.readFileSync(new URL("../../prisma/migrations/20261214180000_gtp/migration.sql", import.meta.url), "utf8");

let pglite: PGlite | undefined;
/** One PGlite per file, schema reset per call; `extra` = more SQL to run after the migration. */
export async function freshDb(extra = "") {
  const pg = (pglite ??= new PGlite());
  await pg.exec("DROP SCHEMA public CASCADE; CREATE SCHEMA public;" + (extra.includes(GTP_MIGRATION) ? "" : GTP_MIGRATION) + extra); // the tender schema holds the GTP tables since 16-Dec-26
  const client = {
    $queryRaw: <T>(q: Prisma.Sql) => pg.query(q.text, q.values as unknown[]).then((r) => r.rows as T),
    $executeRaw: (q: Prisma.Sql) => pg.query(q.text, q.values as unknown[]).then((r) => r.affectedRows ?? 0),
  };
  return { pg, client, env: { client, since: new Date(0) } as QueryEnv };
}

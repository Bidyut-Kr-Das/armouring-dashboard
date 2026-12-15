// The laser-tender tables for PGlite tests (as laser-tender sync/env.ts:36 schemaSql): our copies of its migrations.
import fs from "node:fs";
import path from "node:path";

const MIGRATIONS = ["20261211120000_laser_tender_enquiry", "20261214120000_tender_assignee", "20261215130000_enquiry_followup"];

export function schemaSql(): string {
  return MIGRATIONS.map((d) => fs.readFileSync(path.join(process.cwd(), "prisma", "migrations", d, "migration.sql"), "utf8")).join("\n");
}

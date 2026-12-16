import { expect, test } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import type { Db } from "../../lib/tender/sql.ts";
import { schemaSql } from "./_schema.ts";
import { autoCostBatch } from "../../lib/tender/auto-cost.ts";

test("automatic costing: quoted dockets are costed too, and one batch per 10 minutes however many readers open the desk (16-Dec-26)", async () => {
  const db = new PGlite() as unknown as Db;
  await (db as unknown as PGlite).exec(schemaSql());
  await db.query(`INSERT INTO enquiry (docket_no, master, quotation_no, enquiry_date) VALUES ('ENQ-2-25-26', 'smartsheet', 'LQ26Y-1', '2026-12-14')`);
  await db.query(`INSERT INTO enquiry_item (docket_no, master, party_item_name) VALUES ('ENQ-2-25-26', 'smartsheet', '4C x 16 AL')`);
  const first = await autoCostBatch(db, "2026-12-16", 5_000);
  expect(first.ran).toBe(true);
  expect(first.failed).toBe(1); // the quoted docket was tried (no ERP item yet)
  expect((await autoCostBatch(db, "2026-12-16", 5_000)).ran).toBe(false);
});

// The pending-docs batch's selection SQL runs on Postgres (PGlite) with the tables it reads (25-Dec-26: a bad ORDER expression failed live).
import { expect, test, vi } from "vitest";
vi.setConfig({ testTimeout: 60_000 });
import { PGlite } from "@electric-sql/pglite";
import { pendingDocsBatch } from "../../lib/tender/pending-docs.ts";

test("pending-docs batch: selection query runs finds the docket with an ERP item, skips the one without", async () => {
  const pg = new PGlite();
  await pg.exec(`
    CREATE TABLE sync_state (job text PRIMARY KEY, last_success_at timestamptz, detail jsonb);
    CREATE TABLE enquiry (docket_no text, deleted_at timestamptz, quotation_no text, lost_still_scope text, enquiry_category text, enquiry_date date);
    CREATE TABLE enquiry_item (id bigserial, docket_no text, deleted_at timestamptz, propose_erp_item text);
    CREATE TABLE "SmartsheetTender" ("docketNumber" text, "contractNo" text);
    CREATE TABLE item_document (item_id bigint, docket_no text, kind text, created_at timestamptz DEFAULT now());
    CREATE TABLE gtp_docket ("id" text, "docketNumber" text);
    CREATE TABLE gtp_auto_run ("recordId" text, "status" text, "createdAt" timestamp);
    CREATE TABLE costing_run (id bigserial, docket_no text, created_at timestamptz DEFAULT now(), drive_file_id text);
    INSERT INTO enquiry VALUES ('ENQ-1', NULL, NULL, NULL, 'Purchase', '2026-12-20'), ('ENQ-2', NULL, NULL, NULL, 'Laser Tender', '2026-12-21');
    INSERT INTO enquiry_item (docket_no, propose_erp_item) VALUES ('ENQ-1', NULL), ('ENQ-2', '3 CORE X 300 SQ. MM. AL/ARM - STRIP (XLPE) - 11 KV@FA1300004');`);
  const db = { query: async (sql: string, params?: unknown[]) => ({ rows: (await pg.query(sql, params as never[])).rows as Record<string, unknown>[] }) };
  const r = await pendingDocsBatch(db as never, { budgetMs: 1 });
  expect(r).toMatchObject({ ran: true, left: 1, gtpDockets: [] });
});

// syncSmartsheet({ changed: true }): the follow-up job's quick read of the rows modified since the last run. Names are made up.
import { PGlite } from "@electric-sql/pglite";
import { afterEach, expect, it, vi } from "vitest";
import type { Db } from "../../lib/tender/sql";
import { syncSmartsheet } from "../../lib/tender/sync/smartsheet";
import { schemaSql } from "./_schema";

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it("takes the new docket with its quotation number into both tables; a failed read leaves the mark where it was", async () => {
  vi.stubEnv("TENDER_SMARTSHEET_API_TOKEN", "t");
  vi.stubEnv("TENDER_SMARTSHEET_SHEET_ID", "5621905471000452");
  const pg = new PGlite();
  await pg.exec(schemaSql());
  const db = pg as unknown as Db;
  const mark = "2026-12-17T09:00:00.000Z";
  await db.query(`INSERT INTO sync_state (job, last_modified_cursor) SELECT 'smartsheet:' || k, $1::timestamptz FROM unnest(ARRAY['sales_enquiry', 'item_erp9', 'item_erp10', 'item_erp11']) k`, [mark]);
  const cursor = async () => ((await db.query(`SELECT last_modified_cursor AS c FROM sync_state WHERE job = 'smartsheet:sales_enquiry'`)).rows[0].c as Date).toISOString();
  const urls: string[] = [];
  let up = false;
  const columns = [{ id: 1, title: "Docket No  (Debosmita Nath)" }, { id: 2, title: "Quotation No. (Dipankar)" }, { id: 3, title: "Party Name  (Debosmita Nath)" }];
  vi.stubGlobal("fetch", async (url: string) => {
    urls.push(url);
    if (!up) return new Response("down", { status: 400 });
    const rows = url.includes("/5621905471000452") ? [{ id: 9, modifiedAt: "2026-12-17T10:00:00Z", cells: [{ columnId: 1, value: "ENQ-9" }, { columnId: 2, value: "Q-9" }, { columnId: 3, value: "Alpha" }] }] : [];
    return Response.json({ id: 1, name: "s", columns, rows });
  });

  expect((await syncSmartsheet(db, { changed: true })).tender).toBeUndefined();
  expect(await cursor()).toBe(mark);
  up = true;
  expect(await syncSmartsheet(db, { changed: true })).toMatchObject({ tender: { inserted: 1, failed: 0 } });
  expect(urls.every((u) => u.includes(`rowsModifiedSince=${encodeURIComponent(mark)}`))).toBe(true);
  expect((await db.query(`SELECT "docketNumber", "quotationNumber" FROM "SmartsheetTender"`)).rows).toEqual([{ docketNumber: "ENQ-9", quotationNumber: "Q-9" }]);
  expect((await db.query(`SELECT docket_no FROM enquiry`)).rows).toEqual([{ docket_no: "ENQ-9" }]);
  expect(await cursor()).toBe("2026-12-17T10:00:00.000Z");
}, 60_000);

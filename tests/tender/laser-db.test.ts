import { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it } from "vitest";
import type { Db } from "../../lib/tender/sql.ts";
import { syncLaserDb } from "../../lib/tender/sync/laser-db.ts";
import { schemaSql } from "./_schema.ts";

const SETTINGS = `CREATE TABLE settings (key text PRIMARY KEY, value jsonb NOT NULL);`;
const fresh = async () => {
  const db = new PGlite();
  await db.exec(schemaSql() + SETTINGS);
  return db;
};
const one = async (db: PGlite, sql: string) => (await db.query<Record<string, unknown>>(sql)).rows[0];
const tender = (id: string, docket: string, extra: string) => `INSERT INTO "SmartsheetTender" (id, "updatedAt", "docketNumber", ${extra.split("=")[0]}) VALUES ('${id}', now(), '${docket}', ${extra.split("=")[1]});`;

describe("laser-tender's database into ours (lib/tender/sync/laser-db.ts)", () => {
  let src: PGlite, db: PGlite;
  beforeEach(async () => {
    [src, db] = [await fresh(), await fresh()];
    // the same dockets on both sides, with different row ids (each database made its own)
    await src.exec(tender("s1", "D1", `status='CALL BACK'`) + tender("s2", "D2", `"attachmentUrl"=NULL`) + `UPDATE "SmartsheetTender" SET "cvaValue" = '12.5', "aluminiumPrice" = 250 WHERE "docketNumber" = 'D1';
      UPDATE tender_assignee SET phone = '919000000001' WHERE name = 'AKASH';
      INSERT INTO erp_snapshot (table_name, row_no, data) VALUES ('oracle_open_mc', 1, '{"A":"new"}');
      INSERT INTO sync_log (job, started_at, finished_at, ok, rows_read, rows_written) VALUES ('sfg:oracle_open_mc', now(), now(), true, 1, 1);
      INSERT INTO app_setting (key, value) VALUES ('allocation_reminder_run', '3');`);
    await db.exec(tender("o1", "D1", `status='OLD'`) + tender("o2", "D2", `"attachmentUrl"='https://kept'`) + tender("o3", "D3", `status='ONLY HERE'`) +
      `UPDATE "SmartsheetTender" SET "cvaValue" = 'OURS' WHERE "docketNumber" = 'D2';
      INSERT INTO erp_snapshot (table_name, row_no, data) VALUES ('oracle_open_mc', 1, '{"A":"old"}'), ('oracle_open_mc', 2, '{"A":"gone"}');`);
  });

  it("takes laser-tender's edits by docket, never empties a link, keeps what only we have, replaces the ERP copy", async () => {
    const r = await syncLaserDb(src as unknown as Db, db as unknown as Db);
    expect(r).toMatchObject({ success: true, counts: { tenderRows: 1, assignees: 1, app_setting: 1, erp_snapshot: 1, erpLog: 1 } });
    expect(await one(db, `SELECT id, status FROM "SmartsheetTender" WHERE "docketNumber" = 'D1'`)).toEqual({ id: "o1", status: "CALL BACK" });
    expect((await one(db, `SELECT "attachmentUrl" u FROM "SmartsheetTender" WHERE "docketNumber" = 'D2'`)).u).toBe("https://kept");
    expect((await one(db, `SELECT status FROM "SmartsheetTender" WHERE "docketNumber" = 'D3'`)).status).toBe("ONLY HERE");
    // parsed costing data: laser-tender's value when it has one, ours kept when it has none
    expect(await one(db, `SELECT "cvaValue" c, "aluminiumPrice" a FROM "SmartsheetTender" WHERE "docketNumber" = 'D1'`)).toEqual({ c: "12.5", a: 250 });
    expect((await one(db, `SELECT "cvaValue" c FROM "SmartsheetTender" WHERE "docketNumber" = 'D2'`)).c).toBe("OURS");
    expect((await one(db, `SELECT phone FROM tender_assignee WHERE name = 'AKASH'`)).phone).toBe("919000000001");
    expect((await db.query(`SELECT data->>'A' a FROM erp_snapshot`)).rows).toEqual([{ a: "new" }]);
    expect((await one(db, `SELECT count(*)::int n FROM sync_log WHERE ok AND job = 'laser-db:merge'`)).n).toBe(1);
    // a second run finds nothing to do
    expect((await syncLaserDb(src as unknown as Db, db as unknown as Db)).counts).toMatchObject({ tenderRows: 0, assignees: 0, app_setting: 0, erpLog: 0 });
  });

  it("never overwrites or empties a field edited here; the row's other fields still come (user, 23-Dec-26)", async () => {
    await src.exec(tender("s4", "D4", "status=NULL") + `UPDATE "SmartsheetTender" SET "emailId" = 'new@x' WHERE "docketNumber" = 'D4';`);
    await db.exec(tender("o4", "D4", "status='TENDER DATE EXTENDED'") + `INSERT INTO audit_log (actor, action, table_name, pk, changes) VALUES ('x', 'UPDATE', 'SmartsheetTender', 'D4', '{"status":{"old":null,"new":"TENDER DATE EXTENDED"}}');`);
    expect((await syncLaserDb(src as unknown as Db, db as unknown as Db)).success).toBe(true);
    expect(await one(db, `SELECT status, "emailId" e FROM "SmartsheetTender" WHERE "docketNumber" = 'D4'`)).toEqual({ status: "TENDER DATE EXTENDED", e: "new@x" });
  });

  it("a dry run writes nothing, and the cut-over setting stops the step", async () => {
    expect(await syncLaserDb(src as unknown as Db, db as unknown as Db, { dryRun: true })).toMatchObject({ success: true, dryRun: true, counts: { tenderRows: 1 } });
    expect((await one(db, `SELECT status FROM "SmartsheetTender" WHERE "docketNumber" = 'D1'`)).status).toBe("OLD");
    expect((await one(db, `SELECT count(*)::int n FROM sync_log`)).n).toBe(0);
    await db.exec(`INSERT INTO settings VALUES ('tender_copy_disabled', 'true')`);
    const r = await syncLaserDb(src as unknown as Db, db as unknown as Db);
    expect(r.success).toBe(false);
    expect(r.error).toMatch(/tender_copy_disabled/);
    expect((await one(db, `SELECT status FROM "SmartsheetTender" WHERE "docketNumber" = 'D1'`)).status).toBe("OLD");
  });
});

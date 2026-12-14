import { afterAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import type { Db } from "../../lib/tender/sql";
import { COSTING_JOB, COSTING_SHEET, costingLinks, extractNumericDocket, runCostingRefresh } from "../../lib/tender/sync/costing";
import { EDIT_COLUMNS } from "../../lib/tender/enquiry-edit";
import { schemaSql } from "./_schema";

describe("costing sheet refresh (laser-tender lib/costing.ts)", () => {
  it("reads the docket number as laser-tender did", () => {
    expect(extractNumericDocket("ENQ-12345")).toBe("12345");
    expect(extractNumericDocket("fno_77")).toBe("77");
    expect(extractNumericDocket(" 4321 ")).toBe("4321");
    expect(extractNumericDocket("LPIL/2026/123456/A")).toBe("2026"); // the first 4-6 digit run
    expect(extractNumericDocket("-")).toBeNull();
    expect(extractNumericDocket("abc")).toBeNull();
    expect(extractNumericDocket(null)).toBeNull();
  });

  const main = [
    ["Docket No", "Tender Type Name", "Attachment URL"],
    ["ENQ-100", "HT", "https://drive/a"],
    ["ENQ-100", "HT", "https://drive/a2"], // a repeated docket: the last row
    ["ENQ-200", "LT", "-"],
    ["", "LT", "https://drive/none"],
    ["ENQ-300", "LT", " https://drive/c "],
  ];
  const upload = [
    ["Timestamp", "TM", "Docket", "Link"],
    ["t", "TM1", "ENQ-100", "https://up/ignored"], // the main tab has it
    ["t", "TM2", "ENQ-200", "https://up/b"],
    ["t", "TM3", "ENQ-200", "https://up/b2"], // the first row
    ["t", "TM4", "ENQ-400"],
  ];

  it("main tab by header, last row; upload tab only for a docket the main tab lacks, first row", () => {
    expect([...costingLinks(main, upload)]).toEqual([["100", "https://drive/a2"], ["300", "https://drive/c"], ["200", "https://up/b"]]);
    expect(costingLinks([["Docket No", "Attachment URL"]], upload).size).toBe(0); // no main rows: nothing, the upload tab included
    expect(() => costingLinks([["Docket", "Link"], ["ENQ-1", "x"]])).toThrow(/docketno/);
  });

  const pg = new PGlite();
  afterAll(() => pg.close());
  const db = pg as unknown as Db;
  const edited = Object.values(EDIT_COLUMNS).map((c) => `"${c}"`).join(", ");

  it("writes only attachmentUrl, leaves the person-edited fields, logs the run", async () => {
    await pg.exec(schemaSql());
    await db.query(`INSERT INTO "SmartsheetTender" (id, "updatedAt", "docketNumber", "attachmentUrl", "allocatedTo", status, "reverseAuctionApplicable", "contactNo", "emailId", "emailSubjectLine", "LostStillScope", "cvaValue") VALUES
      ('a', now(), 'ENQ-100', 'ENC1.officepath', 'PRITIKANA', 'quoted', 'yes', '98', 'a@x', 'subj', 'Lost', '12'),
      ('b', now(), 'ENQ-200', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
      ('c', now(), 'ENQ-300', 'https://drive/c', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
      ('d', now(), 'ENQ-999', 'https://old/kept', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
      ('e', now(), 'ENQ-998', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL)`);
    const before = (await db.query(`SELECT id, ${edited}, "cvaValue" FROM "SmartsheetTender" ORDER BY id`)).rows;
    const fetch = async (id: string) => (id === COSTING_SHEET.spreadsheetId ? main : upload);

    const dry = await runCostingRefresh(db, { dryRun: true, fetch });
    expect(dry).toMatchObject({ success: true, dryRun: true, total: 5, matched: 4, written: 2 });
    expect((await db.query(`SELECT count(*)::int AS n FROM sync_log`)).rows[0].n).toBe(0);
    expect((await db.query(`SELECT "attachmentUrl" FROM "SmartsheetTender" WHERE id='a'`)).rows[0].attachmentUrl).toBe("ENC1.officepath");

    expect(await runCostingRefresh(db, { fetch })).toMatchObject({ success: true, total: 5, matched: 4, written: 2, uploadSheet: "ok" });
    expect((await db.query(`SELECT id, "attachmentUrl" FROM "SmartsheetTender" ORDER BY id`)).rows).toEqual([
      { id: "a", attachmentUrl: "https://drive/a2" }, // a match replaces what was there, an office path too
      { id: "b", attachmentUrl: "https://up/b" },
      { id: "c", attachmentUrl: "https://drive/c" },
      { id: "d", attachmentUrl: "https://old/kept" }, // not in the sheets: kept
      { id: "e", attachmentUrl: null },
    ]);
    expect((await db.query(`SELECT id, ${edited}, "cvaValue" FROM "SmartsheetTender" ORDER BY id`)).rows).toEqual(before);
    expect((await db.query(`SELECT job, ok, rows_read, rows_written FROM sync_log`)).rows).toEqual([{ job: COSTING_JOB, ok: true, rows_read: 3, rows_written: 2 }]);

    // again: nothing to change
    expect((await runCostingRefresh(db, { fetch })).written).toBe(0);
  });

  it("upload tab not read: main tab alone; main tab not read: failed, nothing written, logged", async () => {
    await db.query(`UPDATE "SmartsheetTender" SET "attachmentUrl" = NULL`);
    const r = await runCostingRefresh(db, { fetch: async (id) => (id === COSTING_SHEET.spreadsheetId ? main : Promise.reject(new Error("403"))) });
    expect(r).toMatchObject({ success: true, written: 2, uploadSheet: "failed" }); // a and c; b was only in the upload tab
    const f = await runCostingRefresh(db, { fetch: async () => Promise.reject(new Error("no access")) });
    expect(f).toMatchObject({ success: false, error: "no access", written: 0 });
    expect((await db.query(`SELECT ok, message FROM sync_log ORDER BY id DESC LIMIT 1`)).rows[0]).toEqual({ ok: false, message: "no access" });
  });
});

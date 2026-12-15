import { afterAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import type { Db } from "../../lib/tender/sql";
import { COSTING_FILES_JOB, costingFilesToUpload, pickCostingFile, uploadCostingFile } from "../../lib/tender/costing-files";
import { schemaSql } from "./_schema";

describe("costing files from the office share (laser-tender services/costingFileFinder.mjs)", () => {
  it("picks the docket's file as laser-tender's folder walk did", () => {
    const paths = [
      "2024-25/A/COSTING_12345 final.xlsx",
      "2025-26/B/12345 cost sheet.xls",
      "2025-26/B/costing_112345.xlsx", // another number
      "2025-26/B/involvement_12345.xlsx", // no "cost"
      "2025-26/B/costing_12345.pdf",
      "2026-27/C/Costing-12345.xlsx",
    ];
    // the docket's first year folder holds only a loose name, its second an exact one
    expect(pickCostingFile("ENQ-12345-25-26", paths)).toBe("2026-27/C/Costing-12345.xlsx");
    // no exact name in the year folders: the loose one there, not the exact one elsewhere
    expect(pickCostingFile("ENQ-12345-25-26", paths.slice(0, 5))).toBe("2025-26/B/12345 cost sheet.xls");
    // nothing in the year folders, or no year on the docket: the whole share, exact first
    expect(pickCostingFile("ENQ-12345-21-22", paths)).toBe("2024-25/A/COSTING_12345 final.xlsx");
    expect(pickCostingFile("12345", paths.slice(1))).toBe("2026-27/C/Costing-12345.xlsx");
    expect(pickCostingFile("ENQ-12345", ["2019-20\\X\\costing_12345.xlsx"])).toBe("2019-20\\X\\costing_12345.xlsx");
    expect(pickCostingFile("ENQ-2345", paths)).toBeNull();
    expect(pickCostingFile("-", paths)).toBeNull();
  });

  const pg = new PGlite();
  afterAll(() => pg.close());
  const db = pg as unknown as Db;
  const link = async (id: string) => (await db.query(`SELECT "attachmentUrl" FROM "SmartsheetTender" WHERE id = $1`, [id])).rows[0].attachmentUrl;

  it("asks for a file only for a docket without a link (an office path counts as none)", async () => {
    await pg.exec(schemaSql());
    await db.query(`INSERT INTO "SmartsheetTender" (id, "updatedAt", "docketNumber", "attachmentUrl", "allocatedTo") VALUES
      ('a', now(), 'ENQ-100', NULL, 'PRITIKANA'),
      ('b', now(), 'ENQ-200', '-', NULL),
      ('c', now(), 'ENQ-300', 'ENC1.officepath', NULL),
      ('d', now(), 'ENQ-400', 'https://drive/kept', NULL),
      ('e', now(), 'ENQ-500', NULL, NULL)`);
    const picks = await costingFilesToUpload(db, ["./2025-26/costing_100.xlsx", "./2025-26/costing_200.xls", "./2025-26/costing_300.xlsx", "./2025-26/costing_400.xlsx", "bad\tcosting_500.xlsx", ""]);
    expect(picks.sort((x, y) => x.id.localeCompare(y.id))).toEqual([
      { id: "a", docketNumber: "ENQ-100", path: "2025-26/costing_100.xlsx" },
      { id: "b", docketNumber: "ENQ-200", path: "2025-26/costing_200.xls" },
      { id: "c", docketNumber: "ENQ-300", path: "2025-26/costing_300.xlsx" },
    ]);
    expect((await db.query(`SELECT rows_read, rows_written FROM sync_log WHERE job = $1`, [COSTING_FILES_JOB])).rows).toEqual([{ rows_read: 4, rows_written: 3 }]);
  });

  it("puts the file in Drive and its link on the docket, once", async () => {
    const xlsx = Buffer.from("504b030414000600", "hex");
    const sent: string[] = [];
    const put = async (name: string, _bytes: Buffer, description: string) => {
      sent.push(`${name} | ${description}`);
      return `https://drive.google.com/file/d/${sent.length}/view`;
    };
    expect(await uploadCostingFile(db, "c", "2025-26/costing_300.xlsx", xlsx, put)).toEqual({ ok: true, url: "https://drive.google.com/file/d/1/view" });
    expect(await link("c")).toBe("https://drive.google.com/file/d/1/view");
    expect(sent).toEqual(["costing_300.xlsx | Costing of docket ENQ-300. Office share: 2025-26/costing_300.xlsx"]);

    expect(await uploadCostingFile(db, "c", "2025-26/costing_300.xlsx", xlsx, put)).toMatchObject({ ok: false, status: 409 }); // has its link now
    expect(await uploadCostingFile(db, "d", "2025-26/costing_400.xlsx", xlsx, put)).toMatchObject({ ok: false, status: 409 });
    expect(await uploadCostingFile(db, "a", "2025-26/costing_200.xls", xlsx, put)).toMatchObject({ ok: false, status: 400 }); // another docket's file
    expect(await uploadCostingFile(db, "a", "2025-26/costing_100.xlsx", Buffer.from("<html>"), put)).toMatchObject({ ok: false, status: 400 });
    expect(sent.length).toBe(1);
    expect(await link("a")).toBeNull();
    expect((await db.query(`SELECT "allocatedTo" FROM "SmartsheetTender" WHERE id = 'a'`)).rows[0].allocatedTo).toBe("PRITIKANA");
  });
});

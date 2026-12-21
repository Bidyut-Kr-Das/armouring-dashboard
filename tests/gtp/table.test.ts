// The docket sync, on PGlite against the migrations as written (ours and the enquiry
// tables'), so a wrong column or cast fails here and not on the site. Made-up rows only.
import { beforeAll, describe, expect, it } from "vitest";
import { Prisma } from "../../lib/generated/prisma/client.ts";
import { enquiryMailFiles } from "../../lib/gtp/enquiry-mails.ts";
import { runGtpSync, syncDockets } from "../../lib/gtp/sync.ts";
import { fileDocketNo, mailGtpsOf, preApprovedOf, realGtpsOf, replaceRealGtpsFromSheet } from "../../lib/gtp/real-sheet.ts";
import type { Db } from "../../lib/tender/sql.ts";
import { schemaSql } from "../tender/_schema.ts";
import { freshDb } from "./_db.ts";

const SHEET = "5621905471000452";
let db: Awaited<ReturnType<typeof freshDb>>;
let sync: Db;

beforeAll(async () => {
  db = await freshDb(schemaSql());
  sync = { query: (text, params) => db.pg.query(text, params) };
  await db.pg.exec(`
    INSERT INTO gtp_docket ("id", "docketNumber", "utility", "partyName", "updatedAt", "Project", "generationVersion", "titleBlockMode", "titleBlockCustomRows") VALUES
      ('d1', 'ENQ-00001-25-26', 'Utility A', 'Party One', now(), 'Line 1', 2, 'custom', '[{"label": "PACKAGE", "value": "PKG-1"}]'),
      ('d2', 'ENQ-00002-25-26', 'Utility B', 'Party Two', now(), NULL, 0, 'standard', NULL),
      ('d3', 'ENQ-00003-25-26', '', 'Party Three', now(), NULL, NULL, NULL, NULL);
    INSERT INTO gtp_attachment ("id", "recordId", "name", "url", "createdAt", "updatedAt") VALUES
      ('a2', 'd1', 'second.xlsx', 'gtp/d1/second.xlsx', '2026-12-02', now()), ('a1', 'd1', 'first.xlsx', 'https://drive.google.com/file/d/abcdefghijk/view', '2026-12-01', now());
    INSERT INTO gtp_auto_run ("id", "recordId", "status", "step", "counts", "createdAt") VALUES
      ('r1', 'd1', 'done', NULL, '{"items": 2, "filled": 10, "flagged": 1, "missing": 3, "skipped": 0}', (now() AT TIME ZONE 'UTC') - interval '2 hours'),
      ('r2', 'd1', 'running', 'Reading items', NULL, (now() AT TIME ZONE 'UTC') - interval '1 minute'),
      ('r3', 'd2', 'running', 'Reading items', NULL, (now() AT TIME ZONE 'UTC') - interval '30 minutes');
    INSERT INTO gtp_mail ("id", "recordId", "stage", "version", "sentTo", "createdAt") VALUES
      ('m1', 'd1', 'review', 2, 'reviewer@example.com', '2026-12-10 09:00:00'), ('m2', 'd1', 'approved', 2, NULL, '2026-12-10 10:00:00');
    INSERT INTO gtp_smartsheet_file VALUES ('9001', 'ENQ-00001-25-26', 'GTP filled.pdf');
  `);
}, 120_000);

const rows = async () => (await db.pg.query<Record<string, unknown>>(`SELECT * FROM gtp_docket ORDER BY "docketNumber"`)).rows;

describe("gtp docket sync (the daily job's step)", () => {
  it("adds new dockets from the Sales Enquiry rows and updates the four synced fields; the fields typed on the former GTP page stay", async () => {
    await db.pg.exec(`
      INSERT INTO enquiry (docket_no, utility, party_name, project_name, enquiry_tender_no, smartsheet_row_id, source_sheet_id) VALUES
        ('ENQ-00001-25-26', 'Utility A', 'Party One Renamed', 'Project P', 'T-1', 101, ${SHEET}),
        ('ENQ-00004-25-26', NULL, 'Party Four', NULL, NULL, 104, ${SHEET}),
        ('ENQ-00005-25-26', 'Other sheet', 'Party Five', NULL, NULL, 105, 999),
        ('PENDING-1', 'Dashboard made', 'Party Six', NULL, NULL, NULL, NULL);`);
    expect(await syncDockets(sync, SHEET)).toEqual({ created: 1, updated: 1 });
    expect(await syncDockets(sync, SHEET)).toEqual({ created: 0, updated: 0 }); // nothing changed: nothing written
    const all = await rows();
    expect(all.map((r) => r.docketNumber)).toEqual(["ENQ-00001-25-26", "ENQ-00002-25-26", "ENQ-00003-25-26", "ENQ-00004-25-26"]);
    expect(all[0]).toMatchObject({ id: "d1", partyName: "Party One Renamed", Project: "Line 1", generationVersion: 2 });
    expect(all[3]).toMatchObject({ partyName: "Party Four", titleBlockMode: "standard", generationVersion: 0 });
  });

  it("Real GTPs from the GTP sheet: by docket number, Drive links only; the old list and comparisons are cleared", async () => {
    const sheet = [
      ["Docket", "Status", "Drive GTP file", "Drive link"],
      ["00004", "GTP received", "00004 - GTP.xlsx", "https://drive.google.com/file/d/1eyBPPX2hbhvOw-tjuaWMN4ZDUer7RICL/view?usp=drivesdk"],
      ["ENQ-00001-25-26", "In Drive only", "", "https://drive.google.com/open?id=1AqUuZ35RTknUzoJAMS5X2n-N9jFp13Di"],
      ["00002", "Requested - no reply seen", "", ""],
      ["99999", "GTP received", "x.pdf", "https://drive.google.com/file/d/1LVJ2i9V_a-OVjyGzdynk6yqk5BAgJp_z/view"],
    ];
    const files = realGtpsOf(sheet);
    expect(files.map((f) => [f.docket, f.name])).toEqual([["00004", "00004 - GTP.xlsx"], ["00001", "GTP 00001"], ["99999", "x.pdf"]]);
    await db.pg.query(`INSERT INTO gtp_smartsheet_file ("id", "docketNumber", "name") VALUES ('7001', 'ENQ-00004-25-26', 'wrong.pdf')`);
    expect(await replaceRealGtpsFromSheet(sync, files)).toEqual({ listed: 2, unmatched: ["99999"] });
    expect((await db.pg.query(`SELECT "id", "docketNumber", "name" FROM gtp_smartsheet_file ORDER BY 2`)).rows).toEqual([
      { id: "1AqUuZ35RTknUzoJAMS5X2n-N9jFp13Di", docketNumber: "ENQ-00001-25-26", name: "GTP 00001" },
      { id: "1eyBPPX2hbhvOw-tjuaWMN4ZDUer7RICL", docketNumber: "ENQ-00004-25-26", name: "00004 - GTP.xlsx" },
    ]);
    expect(() => realGtpsOf([["Name"], ["x"]])).toThrow(/Docket or Drive link/);
  });

  it("Pre-approved GTP sheet: the docket from the file's name, else the Contract Number, of the same utility; Approved and Un Approved, the item plays no part", async () => {
    expect(["GTP-13499 - Sudipta Koley.xlsx", "16527 - Rev GTP- 16527 RC 2100000002.pdf", "gtp_21950.xlsx", "3C X 50 +35.pdf", "FA0200011 GTP.pdf"].map(fileDocketNo)).toEqual(["13499", "16527", "21950", "", ""]);
    const id = (n: number) => `preApprovedDriveFile_${n}`, link = (n: number) => `https://drive.google.com/open?id=${id(n)}`;
    const before = (await db.pg.query(`SELECT "id", "docketNumber", "utility" FROM gtp_docket ORDER BY 2`)).rows as { id: string; docketNumber: string; utility: string }[];
    await db.pg.query(`UPDATE gtp_docket SET "utility" = CASE WHEN "docketNumber" = 'ENQ-00001-25-26' THEN 'Alpha Power Limited (APL)' WHEN "docketNumber" = 'ENQ-00004-25-26' THEN '' ELSE "utility" END`);
    const sheet = [["Timestamp", "ITEM CODE", "Utility", "GTP ATTACHMENT", "APPROVAL STATUS", "Contract Number", "Item Name"],
      ["", "FA1", "Alpha Power Ltd", link(1), "Un Approved", "S423Y-00039", "3CX70"], // by the file's name
      ["", "FA2", "ALPHA POWER LIMITED (APL)", link(2), "Approved", "ENQ-00001-25-26", "3CX95"],
      ["", "FA3", "Beta Power", link(3), "Un Approved", "00001", "3CX95"], // another utility
      ["", "FA4", "Beta Power", link(4), "Un Approved", "00004", "1CX16"], // the docket has no utility to differ from
      ["", "FA5", "Alpha Power Ltd", link(5), "Approved", "S423Y-00001", "1CX16"]]; // a contract, not a docket
    const files = preApprovedOf(sheet, new Map([[id(1), "GTP-00001 - Someone.xlsx"]]));
    expect((await replaceRealGtpsFromSheet(sync, files)).listed).toBe(3);
    expect((await db.pg.query(`SELECT "id", "docketNumber", "name" FROM gtp_smartsheet_file ORDER BY 1`)).rows).toEqual([
      { id: id(1), docketNumber: "ENQ-00001-25-26", name: "Unapproved - GTP-00001 - Someone.xlsx" },
      { id: id(2), docketNumber: "ENQ-00001-25-26", name: "Approved - GTP 00001 3CX95" },
      { id: id(4), docketNumber: "ENQ-00004-25-26", name: "Unapproved - GTP 00004 1CX16" },
    ]);
    expect(() => preApprovedOf([["Utility"]], new Map())).toThrow(/GTP ATTACHMENT/);
    for (const d of before) await db.pg.query(`UPDATE gtp_docket SET "utility" = $2 WHERE "id" = $1`, [d.id, d.utility]);
  });

  it("mail documents: Laser GTP rows with one docket, from the column, the thread or the subject", () => {
    const link = (n: number) => `https://drive.google.com/file/d/${String(n).repeat(25)}/view?usp=drivesdk`, mail = (t: string) => `https://mail.google.com/mail/u/0/#all/${t}`;
    const row = (company: string, type: string, status: string, file: string, subject: string, docket: string, n: number, t: string) => ["46375.4", company, type, status, file, "Client", subject, docket, "", "App", link(n), "", mail(t)];
    const tab = [["Asmita Mallick – documents mapped to you"], ["Mail date", "Company", "Type", "Status", "File name", "Client", "Mail subject", "Docket no.", "PO no.", "App", "Drive link", "Duplicate check", "Mail link"],
      row("Laser", "GTP", "Approved", "GTP A.pdf", "Re: approval", "ENQ 00001", 1, "t1"),
      row("Laser", "GTP", "Unapproved", "GTP A.pdf", "Fwd: approval", "", 1, "t9"), // the same file again
      row("Laser", "GTP", "Unapproved", "GTP B.pdf", "Re: offer", "", 2, "t2"), // by its thread
      row("Laser", "GTP", "Draft", "GTP C.pdf", "DOCUMENTS AGAINST PO DOCKET ID 00003", "", 3, "t3"),
      row("Laser", "GTP", "Unapproved", "GTP-00001 D.pdf", "Re: offer", "", 4, "t4"), // a bare GTP number is not a docket
      row("Laser", "GTP", "Unapproved", "GTP E.pdf", "ENQ-00001 and ENQ-00002", "", 5, "t5"), // two dockets
      row("Laser", "Drawing", "Approved", "DRG.pdf", "ENQ-00001", "ENQ 00001", 6, "t6"),
      row("GMD", "GTP", "Approved", "GTP F.pdf", "ENQ-00001", "ENQ 00001", 7, "t7")];
    expect(mailGtpsOf(tab, new Map([["t2", "ENQ-00002"]]))).toEqual([
      { docket: "00001", driveId: "1".repeat(25), name: "Approved - GTP A.pdf" },
      { docket: "00002", driveId: "2".repeat(25), name: "Unapproved - GTP B.pdf" },
      { docket: "00003", driveId: "3".repeat(25), name: "Draft - GTP C.pdf" },
    ]);
    expect(() => mailGtpsOf([["x"]], new Map())).toThrow(/File name/);
  });

  it("a GTP sheet failure leaves the old list and still syncs the dockets", async () => {
    const out = await runGtpSync(sync, async () => { throw new Error("Sheets 500"); });
    expect(out).toMatchObject({ status: "partial", created: 0, updated: 0 });
    expect(out.reason).toContain("Sheets 500");
    expect((await db.pg.query(`SELECT count(*)::int AS n FROM gtp_smartsheet_file`)).rows).toEqual([{ n: 3 }]);
    expect(await runGtpSync(sync, async () => [])).toMatchObject({ status: "ok", realGtps: 0 });
  });
});

describe("enquiry mails of a docket (read in-process by AUTO GTP)", () => {
  it("only Laser and outside mails, spaces in the docket ignored", async () => {
    await db.pg.exec(`
      INSERT INTO enquiry_mail (thread_id, status, docket_no, company, subject, attach_names, attach_links, mail_date) VALUES
        ('t1', 'linked', 'ENQ- 00001-25-26', 'Laser', 'Enquiry', 'Spec.pdf', 'https://drive.google.com/file/d/AAAAAAAAAAAA/view', '2026-12-01'),
        ('t2', 'linked', 'ENQ-00001-25-26', 'Other Group Co', 'Not ours', 'X.pdf', 'https://drive.google.com/file/d/BBBBBBBBBBBB/view', '2026-12-02');`);
    expect((await enquiryMailFiles({ $queryRaw: (strings: TemplateStringsArray, ...values: unknown[]) => db.client.$queryRaw(Prisma.sql(strings, ...values)) } as never, "ENQ-00001-25-26")).map((f) => f.path)).toEqual(["/api/drive-file/AAAAAAAAAAAA"]);
  });
});

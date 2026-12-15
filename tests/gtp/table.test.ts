// The gtp-dockets table source and the docket sync, on PGlite against the migrations as written (ours and the enquiry
// tables'), so a wrong column or cast fails here and not on the site. Made-up rows only.
import { beforeAll, describe, expect, it } from "vitest";
import { Prisma } from "../../lib/generated/prisma/client.ts";
import { TABLES } from "../../lib/tables/defs.ts";
import { GTP_TABLES } from "../../lib/tables/defs-gtp.ts";
import { mayRead } from "../../lib/tables/handlers.ts";
import { defaultParams } from "../../lib/tables/params.ts";
import { fetchFacet, fetchRows } from "../../lib/tables/query.ts";
import { enquiryMailFiles } from "../../lib/gtp/enquiry-mails.ts";
import { runGtpSync, syncDockets } from "../../lib/gtp/sync.ts";
import { realGtpsOf, replaceRealGtpsFromSheet } from "../../lib/gtp/real-sheet.ts";
import type { Db } from "../../lib/tender/sql.ts";
import { schemaSql } from "../tender/_schema.ts";
import { freshDb } from "./_db.ts";

const SHEET = "5621905471000452";
const def = GTP_TABLES["gtp-dockets"];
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

const rows = async (text: Record<string, string> = {}) => (await fetchRows(def, { ...defaultParams(def, "FLOW", ""), text, size: 100 }, db.env)).rows;

describe("gtp-dockets table", () => {
  it("is registered, for signed-in readers only, with the old app's 14 columns in its order, and Compare beside Real GTP", async () => {
    expect(TABLES["gtp-dockets"]).toBe(def);
    expect(def.columns.filter((c) => !c.hidden).map((c) => c.label)).toEqual([
      "Docket Number", "Utility", "Party Name", "Project Ref No", "Enquiry/Tender No", "Reference No/LOI No/PO No", "Project",
      "Excel Files", "AUTO GTP", "Real GTP", "Compare", "Orientation", "Title Block", "Generate GTP", "Review",
    ]);
    expect(new Set(def.columns.map((c) => c.key)).size).toBe(def.columns.length);
    for (const [role, may] of [[null, false], ["viewer", true], ["technical", true], ["asset", false]] as const) expect(await mayRead(def, async () => role), String(role)).toBe(may);
  });

  it("shows each docket with its files, latest run, latest review step and Smartsheet GTP files", async () => {
    const [d1, d2, d3] = await rows();
    expect(d1).toMatchObject({
      id: "d1", docketNumber: "ENQ-00001-25-26", project: "Line 1", excelFiles: "Has files", autoGtp: "Running", autoStep: "Reading items", hasDraft: true,
      realGtps: "Has GTP", compare: "Can compare", titleBlock: "Custom", generate: "Generated", version: 2, review: "Approved", reviewStage: "approved", reviewVersion: 2, reviewAt: "2026-12-10T10:00:00Z",
    });
    expect(JSON.parse(String(d1.files))).toEqual([{ id: "a1", name: "first.xlsx" }, { id: "a2", name: "second.xlsx" }]); // upload order; no link leaves the server
    expect(JSON.parse(String(d1.realFiles))).toEqual([{ id: "9001", name: "GTP filled.pdf" }]);
    expect(JSON.parse(String(d1.titleRows))).toEqual([{ label: "PACKAGE", value: "PKG-1" }]);
    // A run "running" for longer than 10 minutes stopped with its server.
    expect(d2).toMatchObject({ autoGtp: "Failed", autoMessage: "The run stopped before it finished. Start it again.", hasDraft: false, excelFiles: "No files", generate: "Not generated", review: "Not sent", titleBlock: "Standard" });
    expect(d3).toMatchObject({ autoGtp: "Not run", realGtps: "No GTP", compare: "No Real GTP", titleBlock: "Standard", version: 0, files: null });
  });

  it("a column's contains box finds the row, and gives the old app's filter words", async () => {
    expect((await rows({ partyName: "party two" })).map((r) => r.id)).toEqual(["d2"]);
    expect((await rows({ docketNumber: "00003" })).map((r) => r.id)).toEqual(["d3"]);
    const facet = async (column: string) => (await fetchFacet(def, column, defaultParams(def, "FLOW", ""), "", 0, db.env)).options.filter((o) => o.count).map((o) => `${o.value}:${o.count}`).sort();
    expect(await facet("autoGtp")).toEqual(["Failed:1", "Not run:1", "Running:1"]);
    expect(await facet("review")).toEqual(["Approved:1", "Not sent:2"]);
    expect(await facet("excelFiles")).toEqual(["Has files:1", "No files:2"]);
  });
});

describe("gtp docket sync (the daily job's step)", () => {
  it("adds new dockets from the Sales Enquiry rows and updates the four synced fields; the GTP page's own fields stay", async () => {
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
    expect(all[0]).toMatchObject({ id: "d1", partyName: "Party One Renamed", projectRefNo: "Project P", enquiryTenderNo: "T-1", project: "Line 1", version: 2 });
    expect(all[3]).toMatchObject({ utility: "", partyName: "Party Four", titleBlock: "Standard", version: 0 });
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

  it("a GTP sheet failure leaves the old list and still syncs the dockets", async () => {
    const out = await runGtpSync(sync, async () => { throw new Error("Sheets 500"); });
    expect(out).toMatchObject({ status: "partial", created: 0, updated: 0 });
    expect(out.reason).toContain("Sheets 500");
    expect((await db.pg.query(`SELECT count(*)::int AS n FROM gtp_smartsheet_file`)).rows).toEqual([{ n: 2 }]);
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

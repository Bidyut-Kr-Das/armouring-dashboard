// The GTP migration and the exact copy (lib/gtp/copy.ts), on PGlite: the old app's tables (as its migrations leave them)
// and ours live side by side in one database, since their names differ. Made-up rows only.
import { beforeAll, describe, expect, it } from "vitest";
import { GTP_COPY, checkTables, copyDisabled, copyTables, type Run } from "../../lib/gtp/copy.ts";
import { freshDb } from "./_db.ts";

// The source schema after its 12 migrations (laser-gtp-generation prisma/migrations): note the column order of "DocketRecord".
const SOURCE = `
CREATE TABLE "DocketRecord" ("id" TEXT PRIMARY KEY, "docketNumber" TEXT, "utility" TEXT, "partyName" TEXT, "projectRefNo" TEXT, "enquiryTenderNo" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL, "loiNo" TEXT, "Project" TEXT, "generationVersion" INTEGER DEFAULT 0,
  "titleBlockCustomRows" JSONB, "titleBlockMode" TEXT DEFAULT 'standard');
CREATE TABLE "Attachment" ("id" TEXT PRIMARY KEY, "recordId" TEXT NOT NULL, "name" TEXT NOT NULL, "url" TEXT NOT NULL, "type" TEXT, "size" INTEGER,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL);
CREATE TABLE "GtpMail" ("id" TEXT PRIMARY KEY, "recordId" TEXT NOT NULL, "stage" TEXT NOT NULL, "version" INTEGER NOT NULL, "sentTo" TEXT, "cc" TEXT, "byUser" TEXT,
  "messageId" TEXT, "fileName" TEXT, "pdf" BYTEA, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE "AutoGtpRun" ("id" TEXT PRIMARY KEY, "recordId" TEXT NOT NULL, "status" TEXT NOT NULL DEFAULT 'running', "step" TEXT, "message" TEXT, "counts" JSONB,
  "result" JSONB, "pages" JSONB, "startedBy" TEXT, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "finishedAt" TIMESTAMP(3));
CREATE TABLE "SmartsheetGtp" ("id" TEXT PRIMARY KEY, "docketNumber" TEXT NOT NULL, "name" TEXT NOT NULL);
INSERT INTO "DocketRecord" ("id", "docketNumber", "utility", "partyName", "updatedAt", "Project", "generationVersion", "titleBlockCustomRows", "titleBlockMode") VALUES
  ('d1', 'ENQ-00001-25-26', 'Utility A', 'Party "One" & Co', '2026-07-23 11:03:04.123', 'Line – 1', 3, '[{"label": "OWNER", "value": "A\\nB"}]', 'custom'),
  ('d2', NULL, NULL, NULL, '2026-07-24 00:00:00', NULL, NULL, NULL, NULL),
  ('d3', 'ENQ-00003-25-26', '', 'Party Three', '2026-12-01 23:59:59.999', '', 0, NULL, 'none');
INSERT INTO "Attachment" ("id", "recordId", "name", "url", "type", "size", "updatedAt") VALUES ('a1', 'd1', 'GTP one.xlsx', 'https://drive.google.com/file/d/abcdefghijk/view', NULL, 12345, '2026-07-23 12:00:00');
INSERT INTO "GtpMail" ("id", "recordId", "stage", "version", "sentTo", "pdf", "createdAt") VALUES
  ('m1', 'd1', 'review', 3, 'reviewer@example.com', '\\x255044462d00ff10', '2026-11-16 09:00:00.5'), ('m2', 'd1', 'approved', 3, NULL, NULL, '2026-11-16 10:00:00');
INSERT INTO "AutoGtpRun" ("id", "recordId", "status", "counts", "result", "pages", "finishedAt") VALUES
  ('r1', 'd1', 'done', '{"items": 2}', '{"items": [], "notes": ["é – ₹"]}', '{"TS.pdf": ["page one", "page two"]}', '2026-12-11 09:05:00.001'), ('r2', 'd3', 'failed', NULL, NULL, NULL, NULL);
INSERT INTO "SmartsheetGtp" VALUES ('9001', 'ENQ-00001-25-26', 'GTP filled.pdf');
`;

let db: Awaited<ReturnType<typeof freshDb>>;
let run: Run;
beforeAll(async () => {
  db = await freshDb(SOURCE);
  run = (sql, params = []) => db.pg.query(sql, params).then((r) => r.rows as Record<string, unknown>[]);
}, 60_000);

describe("gtp migration", () => {
  it("creates the five tables with the source's columns", async () => {
    for (const t of GTP_COPY) {
      const cols = (await run(`SELECT column_name AS c FROM information_schema.columns WHERE table_name = $1 ORDER BY ordinal_position`, [t.to])).map((r) => r.c);
      const source = (await run(`SELECT column_name AS c FROM information_schema.columns WHERE table_name = $1 ORDER BY ordinal_position`, [t.from])).map((r) => r.c);
      expect(cols, t.to).toEqual(source);
      expect(Object.keys(t.columns).sort(), t.to).toEqual([...cols].sort());
    }
  });

  it("refuses a stage, status or title block mode the app never writes; nulls pass", async () => {
    await run(`INSERT INTO gtp_docket ("id", "updatedAt", "titleBlockMode") VALUES ('x1', now(), NULL)`);
    await expect(run(`INSERT INTO gtp_docket ("id", "updatedAt", "titleBlockMode") VALUES ('x2', now(), 'fancy')`)).rejects.toThrow(/titleBlockMode_check/);
    await expect(run(`INSERT INTO gtp_mail ("id", "recordId", "stage", "version") VALUES ('x', 'x1', 'sent', 1)`)).rejects.toThrow(/stage_check/);
    await expect(run(`INSERT INTO gtp_auto_run ("id", "recordId", "status") VALUES ('x', 'x1', 'queued')`)).rejects.toThrow(/status_check/);
    await expect(run(`INSERT INTO gtp_attachment ("id", "recordId", "name", "url", "updatedAt") VALUES ('x', 'nobody', 'a', 'b', now())`)).rejects.toThrow(/fkey/);
  });
});

describe("gtp copy", () => {
  it("differs before the copy, matches after it, and replaces what was here", async () => {
    expect((await checkTables(run, run)).filter((r) => !r.same).map((r) => r.table)).toEqual(GTP_COPY.map((t) => t.to));
    const lines: string[] = [];
    await copyTables(run, run, (l) => lines.push(l));
    expect(lines).toEqual(["gtp_docket: 3 rows", "gtp_attachment: 1 rows", "gtp_mail: 2 rows", "gtp_auto_run: 2 rows", "gtp_smartsheet_file: 1 rows"]);
    expect((await checkTables(run, run)).every((r) => r.same)).toBe(true);
    expect(await run(`SELECT "id" FROM gtp_docket ORDER BY 1`)).toEqual([{ id: "d1" }, { id: "d2" }, { id: "d3" }]); // x1 of the test above is gone
  });

  it("copies every value as it was: milliseconds, nulls, empty text, jsonb, the PDF bytes", async () => {
    const same = async (from: string, to: string) => expect(await run(`SELECT * FROM "${to}" ORDER BY "id"`)).toEqual(await run(`SELECT * FROM "${from}" ORDER BY "id"`));
    for (const t of GTP_COPY) await same(t.from, t.to);
    const [m] = await run(`SELECT encode("pdf", 'hex') AS hex, "createdAt"::text AS at FROM gtp_mail WHERE "id" = 'm1'`);
    expect(m).toEqual({ hex: "255044462d00ff10", at: "2026-11-16 09:00:00.5" });
  });

  it("pages through a table larger than one batch, and a change on either side shows as DIFF", async () => {
    await run(`INSERT INTO "SmartsheetGtp" SELECT (10000 + g)::text, 'ENQ-' || g, 'GTP ' || g || '.xlsx' FROM generate_series(1, 1203) g`);
    await copyTables(run, run);
    expect(await run(`SELECT count(*)::int AS n FROM gtp_smartsheet_file`)).toEqual([{ n: 1204 }]);
    expect((await checkTables(run, run)).every((r) => r.same)).toBe(true);
    await run(`UPDATE gtp_docket SET "loiNo" = 'edited here' WHERE "id" = 'd2'`);
    expect((await checkTables(run, run)).filter((r) => !r.same).map((r) => r.table)).toEqual(["gtp_docket"]);
  });

  it("is refused once gtp_copy_disabled is set", () => {
    expect([null, undefined, "", "false", "null"].map(copyDisabled)).toEqual([false, false, false, false, false]);
    expect(["true", '"2026-12-20"', "1"].map(copyDisabled)).toEqual([true, true, true]);
  });
});

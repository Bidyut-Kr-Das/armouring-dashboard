// The GTP page's writes (lib/gtp/desk.ts) on PGlite against the migration as written. The document builder, the AI run,
// the file store and the mail sender are fakes: nothing here reaches Smartsheet, Google, n8n or Anthropic. Made-up rows only.
import { beforeAll, describe, expect, it } from "vitest";
import {
  addFiles, fileOf, generateDoc, latestRun, mayViewGtp, mayWriteGtp, realGtpBlock, removeFile, reviewStep, runAuto, saveField, saveTitleBlock, startAutoRun, uploadBlock,
  type GtpMailOut, type GtpUser,
} from "../../lib/gtp/desk.ts";
import type { Db } from "../../lib/tender/sql.ts";
import { freshDb } from "./_db.ts";

const viewer: GtpUser = { email: "viewer@example.com", role: "viewer" };
const tech: GtpUser = { email: "tech@example.com", role: "technical" };
const asset: GtpUser = { email: "cars@example.com", role: "asset" };

let pg: Awaited<ReturnType<typeof freshDb>>["pg"];
let db: Db;
const one = async (sql: string) => (await pg.query(sql)).rows[0] as Record<string, unknown>;
const count = async (table: string) => Number((await one(`SELECT count(*)::int AS n FROM ${table}`)).n);

// The fakes count their calls: a refused request must reach none of them.
const generated: string[] = [];
const mails: GtpMailOut[] = [];
const PDF = Buffer.from("%PDF-made-up");
const generate = async (recordId: string, format: string, orientation: string, source: string) => {
  generated.push(`${recordId}:${format}:${orientation}:${source}`);
  return { ok: true as const, buffer: PDF, version: 3, filename: `ENQ-00001-25-26_v3.${format}` };
};
const send = async (mail: GtpMailOut) => {
  mails.push(mail);
  return "msg-1";
};

beforeAll(async () => {
  ({ pg } = await freshDb());
  db = { query: (text, params) => pg.query(text, params) };
  await pg.exec(`
    INSERT INTO gtp_docket ("id", "docketNumber", "utility", "updatedAt") VALUES ('d1', 'ENQ-00001-25-26', 'Utility A', now()), ('d2', NULL, NULL, now());
    INSERT INTO gtp_attachment ("id", "recordId", "name", "url", "updatedAt") VALUES ('old', 'd1', 'old.xlsx', 'https://drive.google.com/file/d/abcdefghijk/view', now());
    INSERT INTO gtp_smartsheet_file VALUES ('9001', 'ENQ-00001-25-26', 'GTP filled.pdf');`);
}, 120_000);

describe("who may do what on the GTP page", () => {
  it("any signed-in user reads (not the asset desk); writing needs the edit.gtp right", () => {
    expect([null, viewer, tech, asset, { email: "a@example.com", role: "admin" }, { email: "c@example.com", role: "costing" }].map((u) => [mayViewGtp(u), mayWriteGtp(u)])).toEqual([
      [false, false], [true, false], [true, true], [false, false], [true, true], [true, true],
    ]);
  });

  it("a viewer cannot generate, upload, edit, run AUTO GTP, approve or mail; nothing is built, sent or written", async () => {
    const info = async () => ({ size: 1, contentType: "application/octet-stream" });
    const tries = [
      () => generateDoc(viewer, { recordId: "d1", format: "pdf" }, generate),
      () => saveField(db, viewer, "d1", "loiNo", "LOI-1"),
      () => saveTitleBlock(db, viewer, "d1", "none", []),
      () => uploadBlock(db, viewer, "gtp/d1/a.xlsx"),
      () => addFiles(db, viewer, "d1", [{ pathname: "gtp/d1/a.xlsx", name: "a.xlsx" }], info),
      () => removeFile(db, viewer, "old", async () => expect.unreachable()),
      () => startAutoRun(db, viewer, "d1"),
      () => reviewStep(db, viewer, { recordId: "d1", action: "review", to: "x@example.com", subject: "s", message: "m" }, { generate, send }),
      () => reviewStep(db, viewer, { recordId: "d1", action: "approve" }, { generate, send }),
    ];
    for (const t of tries) expect(await t()).toMatchObject({ ok: false, status: 403 });
    for (const who of [null, asset]) {
      expect(await generateDoc(who, { recordId: "d1" }, generate)).toMatchObject({ ok: false, status: 401 });
      expect(await fileOf(db, who, "old")).toMatchObject({ ok: false, status: 401 });
      expect(await realGtpBlock(db, who, "9001")).toMatchObject({ status: 401 });
    }
    expect([generated, mails]).toEqual([[], []]);
    expect(await one(`SELECT "loiNo", "titleBlockMode", "generationVersion" FROM gtp_docket WHERE "id" = 'd1'`)).toEqual({ loiNo: null, titleBlockMode: "standard", generationVersion: 0 });
    expect([await count("gtp_attachment"), await count("gtp_auto_run"), await count("gtp_mail")]).toEqual([1, 0, 0]);
    // ...but reads what the page shows
    expect(await fileOf(db, viewer, "old")).toMatchObject({ ok: true, name: "old.xlsx" });
    expect(await realGtpBlock(db, viewer, "9001")).toBeNull();
    expect(await realGtpBlock(db, viewer, "1234")).toMatchObject({ status: 404 }); // not a file the daily job listed
  });
});

describe("fields, title block and files", () => {
  it("only the two typed columns can be set; the title block keeps clean rows", async () => {
    expect(await saveField(db, tech, "d1", "loiNo", "  LOI-7 ")).toEqual({ ok: true });
    expect(await saveField(db, tech, "d1", "project", "Line 2")).toEqual({ ok: true });
    for (const field of ["docketNumber", "generationVersion", "utility", "id\" = 'x' --"]) expect(await saveField(db, tech, "d1", field, "9"), field).toMatchObject({ ok: false, status: 400 });
    expect(await saveField(db, tech, "nope", "loiNo", "x")).toMatchObject({ status: 404 });
    expect(await saveTitleBlock(db, tech, "d1", "custom", [{ label: " PACKAGE ", value: "PKG-1" }, { label: "", value: "" }, null])).toEqual({ ok: true });
    expect(await saveTitleBlock(db, tech, "d1", "banner", [])).toMatchObject({ ok: false });
    expect(await one(`SELECT "loiNo", "Project", "docketNumber", "titleBlockMode", "titleBlockCustomRows" FROM gtp_docket WHERE "id" = 'd1'`)).toEqual({
      loiNo: "LOI-7", Project: "Line 2", docketNumber: "ENQ-00001-25-26", titleBlockMode: "custom", titleBlockCustomRows: [{ label: "PACKAGE", value: "PKG-1" }],
    });
    expect(await saveTitleBlock(db, tech, "d1", "none", [])).toEqual({ ok: true }); // the custom rows are kept for a later return to "custom"
    expect(await one(`SELECT "titleBlockMode", jsonb_array_length("titleBlockCustomRows") AS n FROM gtp_docket WHERE "id" = 'd1'`)).toEqual({ titleBlockMode: "none", n: 1 });
  });

  it("records only Excel files that are in the docket's own folder of the store, in upload order", async () => {
    const store = new Map([["gtp/d1/a-x1.xlsx", 10], ["gtp/d1/b-x2.xls", 20], ["gtp/d2/c.xlsx", 5], ["gtp/d1/huge.xlsx", 26 * 1024 * 1024]]);
    const info = async (p: string) => (store.has(p) ? { size: store.get(p)!, contentType: "application/vnd.ms-excel" } : null);
    expect(await uploadBlock(db, tech, "gtp/d1/a.xlsx")).toBeNull();
    expect(await uploadBlock(db, tech, "gtp/d1/tender.pdf")).toMatchObject({ status: 400 });
    expect(await uploadBlock(db, tech, "gtp/unknown/a.xlsx")).toMatchObject({ status: 404 });
    for (const bad of [[{ pathname: "gtp/d2/c.xlsx", name: "c.xlsx" }], [{ pathname: "gtp/d1/gone.xlsx", name: "gone.xlsx" }], [{ pathname: "gtp/d1/a-x1.xlsx", name: "a.pdf" }], [{ pathname: "gtp/d1/huge.xlsx", name: "huge.xlsx" }], []])
      expect(await addFiles(db, tech, "d1", bad, info), JSON.stringify(bad)).toMatchObject({ ok: false });
    expect(await count("gtp_attachment")).toBe(1);
    expect(await addFiles(db, tech, "d1", [{ pathname: "gtp/d1/b-x2.xls", name: "b.xls" }, { pathname: "gtp/d1/a-x1.xlsx", name: "a.xlsx" }], info)).toMatchObject({ ok: true, files: [{ name: "b.xls" }, { name: "a.xlsx" }] });
    expect((await pg.query(`SELECT "name", "url", "size" FROM gtp_attachment WHERE "recordId" = 'd1' AND "id" <> 'old' ORDER BY "createdAt", "id"`)).rows).toEqual([
      { name: "b.xls", url: "gtp/d1/b-x2.xls", size: 20 }, { name: "a.xlsx", url: "gtp/d1/a-x1.xlsx", size: 10 },
    ]);
    // Removing: the store file goes with its row; a Drive file of the old app is only unlisted.
    const removed: string[] = [];
    const remove = async (p: string) => void removed.push(p);
    const id = String((await one(`SELECT "id" FROM gtp_attachment WHERE "name" = 'a.xlsx'`)).id);
    expect(await removeFile(db, tech, id, remove)).toEqual({ ok: true });
    expect(await removeFile(db, tech, "old", remove)).toEqual({ ok: true });
    expect(await removeFile(db, tech, id, remove)).toMatchObject({ status: 404 });
    expect(removed).toEqual(["gtp/d1/a-x1.xlsx"]);
  });
});

describe("AUTO GTP run", () => {
  it("starts once, writes its progress and its draft, and hands what the AI read to the next run", async () => {
    expect(await startAutoRun(db, tech, "d2")).toMatchObject({ status: 404 }); // no docket number
    const first = await startAutoRun(db, tech, "d1");
    if (!first.ok || !first.job) throw new Error("not started");
    expect(first.run).toMatchObject({ status: "running", step: "Starting", hasDraft: false });
    expect(await startAutoRun(db, tech, "d1")).toMatchObject({ ok: true, job: null, run: { id: first.run.id } }); // second click: the same run

    const seen: unknown[] = [];
    const build = async (record: { docketNumber: string }, onStep: (s: string) => Promise<void>, previous?: unknown) => {
      seen.push(previous);
      await onStep("Reading items");
      expect(await latestRun(db, "d1")).toMatchObject({ status: "running", step: "Reading items" });
      return { counts: { items: 1, filled: 4, flagged: 1, missing: 2, skipped: 0 }, pages: { "spec.pdf": ["page one\u0000"] }, items: [{ name: record.docketNumber }], aiCache: { items: "k", files: {} } };
    };
    await runAuto(db, first.job, build);
    expect(await latestRun(db, "d1")).toMatchObject({ status: "done", step: null, hasDraft: true, counts: { items: 1, filled: 4 } });
    expect(await one(`SELECT "startedBy", "result"->'items'->0->>'name' AS item, "pages"->'spec.pdf'->>0 AS page, "finishedAt" IS NOT NULL AS finished FROM gtp_auto_run`)).toEqual({ startedBy: "tech@example.com", item: "ENQ-00001-25-26", page: "page one", finished: true });

    const second = await startAutoRun(db, tech, "d1");
    if (!second.ok || !second.job) throw new Error("not started");
    await runAuto(db, second.job, async (r, s, previous) => {
      seen.push(previous);
      throw new Error("Smartsheet 500");
    });
    expect(seen).toEqual([undefined, { items: "k", files: {} }]);
    expect(await latestRun(db, "d1")).toMatchObject({ status: "failed", message: "Smartsheet 500", hasDraft: true }); // the earlier draft stays usable
  });

  it("a run still running after 10 minutes reads as failed, and a new one can start", async () => {
    await pg.exec(`INSERT INTO gtp_auto_run ("id", "recordId", "step", "createdAt") VALUES ('stuck', 'd1', 'Reading tender', (now() AT TIME ZONE 'UTC') - interval '11 minutes' + interval '1 hour')`);
    expect(await latestRun(db, "d1")).toMatchObject({ id: "stuck", status: "running" }); // dated ahead: not stale yet
    await pg.exec(`UPDATE gtp_auto_run SET "createdAt" = (now() AT TIME ZONE 'UTC') - interval '11 minutes' WHERE "id" = 'stuck'; UPDATE gtp_auto_run SET "createdAt" = "createdAt" - interval '1 hour' WHERE "id" <> 'stuck'`);
    expect(await latestRun(db, "d1")).toMatchObject({ id: "stuck", status: "failed", message: "The run stopped before it finished. Start it again." });
    expect(await startAutoRun(db, tech, "d1")).toMatchObject({ ok: true, job: { recordId: "d1" } });
  });
});

describe("review flow", () => {
  it("mails the PDF for review, approves it, then mails that same PDF to the client; nothing goes out of order", async () => {
    const deps = { generate, send };
    const mail = { to: "reviewer@example.com; second@example.com", cc: "", subject: "GTP for review", message: "Dear Team,\n<please> check" };
    expect(await reviewStep(db, tech, { recordId: "d1", action: "approve" }, deps)).toMatchObject({ ok: false, error: "Nothing is waiting for approval on this docket" });
    expect(await reviewStep(db, tech, { recordId: "d1", action: "client", ...mail }, deps)).toMatchObject({ ok: false, error: "This GTP is not approved yet" });
    expect(await reviewStep(db, tech, { recordId: "d1", action: "review", ...mail, to: "not an address" }, deps)).toMatchObject({ ok: false, error: "Check the To / CC addresses" });
    expect(await reviewStep(db, tech, { recordId: "d1", action: "review", ...mail, subject: " " }, deps)).toMatchObject({ ok: false });
    expect(await reviewStep(db, tech, { recordId: "d1", action: "publish" }, deps)).toMatchObject({ ok: false, status: 400 });
    expect([generated, mails, await count("gtp_mail")]).toEqual([[], [], 0]);

    // The internal draft is never mailed: "auto-draft" falls back to the Excel files.
    expect(await reviewStep(db, tech, { recordId: "d1", action: "review", orientation: "landscape", source: "auto-draft", ...mail }, deps)).toEqual({ ok: true, review: { stage: "review", version: 3, sentTo: "reviewer@example.com, second@example.com" } });
    expect(generated).toEqual(["d1:pdf:landscape:excel"]);
    expect(mails[0]).toMatchObject({ to: "reviewer@example.com, second@example.com", fileName: "ENQ-00001-25-26_v3.pdf" });
    expect(await reviewStep(db, tech, { recordId: "d1", action: "client", ...mail }, deps)).toMatchObject({ ok: false, error: "This GTP is not approved yet" });

    expect(await reviewStep(db, tech, { recordId: "d1", action: "approve" }, deps)).toEqual({ ok: true, review: { stage: "approved", version: 3, sentTo: null } });
    expect(await reviewStep(db, tech, { recordId: "d1", action: "client", ...mail, to: "client@example.com" }, deps)).toEqual({ ok: true, review: { stage: "client", version: 3, sentTo: "client@example.com" } });
    expect(generated.length).toBe(1); // the client gets the reviewed file, not a new one
    expect(Buffer.from(mails[1].pdf).toString()).toBe(PDF.toString());
    expect(mails.length).toBe(2);
    expect((await pg.query(`SELECT "stage", "byUser", "messageId", "pdf" IS NOT NULL AS pdf FROM gtp_mail ORDER BY "createdAt", "stage" DESC`)).rows).toEqual([
      { stage: "review", byUser: "tech@example.com", messageId: "msg-1", pdf: true },
      { stage: "approved", byUser: "tech@example.com", messageId: null, pdf: false },
      { stage: "client", byUser: "tech@example.com", messageId: "msg-1", pdf: false },
    ]);
  });

  it("a mail service failure records nothing, and a failed document sends nothing", async () => {
    const before = await count("gtp_mail");
    const mail = { recordId: "d1", action: "review", to: "reviewer@example.com", subject: "s", message: "m" };
    expect(await reviewStep(db, tech, mail, { generate, send: async () => { throw new Error("The mail service did not answer. Check Sent mail before trying again."); } })).toMatchObject({ ok: false, status: 500, error: expect.stringContaining("did not answer") });
    expect(await reviewStep(db, tech, mail, { generate: async () => ({ ok: false, status: 400, error: "No Excel files uploaded for this record" }), send: async () => expect.unreachable() })).toEqual({ ok: false, status: 400, error: "No Excel files uploaded for this record" });
    expect(await count("gtp_mail")).toBe(before);
  });
});

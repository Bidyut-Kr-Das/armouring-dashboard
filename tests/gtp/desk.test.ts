// The GTP writes (lib/gtp/desk.ts) on PGlite against the migration as written. The document builder and the AI run
// are fakes: nothing here reaches Smartsheet, Google, n8n or Anthropic. Made-up rows only.
import { beforeAll, describe, expect, it } from "vitest";
import {
  generateDoc, latestRun, mayViewGtp, mayWriteGtp, realGtpBlock, runAuto, startAutoRun, type GtpUser,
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
const PDF = Buffer.from("%PDF-made-up");
const generate = async (recordId: string, format: string, orientation: string, source: string) => {
  generated.push(`${recordId}:${format}:${orientation}:${source}`);
  return { ok: true as const, buffer: PDF, version: 3, filename: `ENQ-00001-25-26_v3.${format}` };
};
beforeAll(async () => {
  ({ pg } = await freshDb());
  db = { query: (text, params) => pg.query(text, params) };
  await pg.exec(`
    INSERT INTO gtp_docket ("id", "docketNumber", "utility", "updatedAt") VALUES ('d1', 'ENQ-00001-25-26', 'Utility A', now()), ('d2', NULL, NULL, now());
    INSERT INTO gtp_smartsheet_file VALUES ('9001', 'ENQ-00001-25-26', 'GTP filled.pdf');`);
}, 120_000);

describe("who may do what with a GTP", () => {
  it("any signed-in user reads (not the asset desk); writing needs the edit.gtp right", () => {
    expect([null, viewer, tech, asset, { email: "a@example.com", role: "admin" }, { email: "c@example.com", role: "costing" }].map((u) => [mayViewGtp(u), mayWriteGtp(u)])).toEqual([
      [false, false], [true, false], [true, true], [false, false], [true, true], [true, true],
    ]);
  });

  it("a viewer cannot generate or run AUTO GTP; nothing is built or written", async () => {
    const tries = [
      () => generateDoc(viewer, { recordId: "d1", format: "pdf" }, generate),
      () => startAutoRun(db, viewer, "d1"),
    ];
    for (const t of tries) expect(await t()).toMatchObject({ ok: false, status: 403 });
    for (const who of [null, asset]) {
      expect(await generateDoc(who, { recordId: "d1" }, generate)).toMatchObject({ ok: false, status: 401 });
      expect(await realGtpBlock(db, who, "9001")).toMatchObject({ status: 401 });
    }
    expect(generated).toEqual([]);
    expect(await count("gtp_auto_run")).toBe(0);
    // ...but reads what the page shows
    expect(await realGtpBlock(db, viewer, "9001")).toBeNull();
    expect(await realGtpBlock(db, viewer, "1234")).toMatchObject({ status: 404 }); // not a file the daily job listed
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

    // no new document: the same draft is kept, and the run says so (Puja, 17-Dec-26)
    const same = await startAutoRun(db, tech, "d1");
    if (!same.ok || !same.job) throw new Error("not started");
    await runAuto(db, same.job, async () => ({ unchanged: "No new document since the last run: the same GTP is kept" }));
    expect(await latestRun(db, "d1")).toMatchObject({ status: "done", hasDraft: true, message: "No new document since the last run: the same GTP is kept", counts: { items: 1, filled: 4 } });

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

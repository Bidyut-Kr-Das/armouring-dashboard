// What a person does on the GTP page (app/gtp), behind the routes app/api/gtp/* and the actions app/gtp/actions.ts.
// Ported from laser-gtp-generation app/api/records (PATCH), upload, auto-gtp and review route.ts, 14-Dec-26. Changed:
// every write asks for the `edit.gtp` right (the old app let any signed-in user write); a field edit takes loiNo and
// project only (the old PATCH also took docketNumber and generationVersion); files are in private Blob, not Drive.
// Plain SQL on a Db, and the document builder, the AI run and the mail sender are passed in, so tests need none of them.
import { driveFileName, driveIdOf, replaceRealGtpsFromSheet, type RealGtp } from "./real-sheet.ts";
import { can, onlyPath } from "../access/roles.ts";
import type { Db } from "../tender/sql.ts";
import { GTP_RUN_STALE_MINUTES } from "../tables/defs-gtp.ts";
import { GTP_FILE_MAX_BYTES, isExcelName, isGtpFilePath, parseGtpFilePath } from "./files.ts";
import type { GenerateResult, GtpSource } from "./generate-for-record.ts";
import { gtpEnv } from "./env.ts";
import { compareGtp, labelKey, realGtpRows, valueKey, type CompareSummary } from "./compare.ts";
import type { ErpItem } from "./auto/sources.ts";
import { docxBlocks, DOCX_MAX_BYTES, type DocxBlock } from "./preview.ts";
import { pairLabels, readAnyGtp, sameValues } from "./read-any.ts";
import { isSheetFile, xlsxBlocks } from "./xlsx.ts";

export type GtpUser = { email?: string | null; name?: string | null; role?: string | null } | null | undefined;
export type Fail = { ok: false; status: number; error: string };
const fail = (error: string, status = 400): Fail => ({ ok: false, status, error });

export const NO_GTP_WRITE = "You can view the GTP list, but not change it: that needs the GTP right (ask the admin).";
/** Any signed-in user, except a role kept to one desk (asset). */
export const mayViewGtp = (u: GtpUser) => !!u?.email && !onlyPath(u.role);
export const mayWriteGtp = (u: GtpUser) => mayViewGtp(u) && can(u, "edit.gtp");
export const viewBlock = (u: GtpUser): Fail | null => (mayViewGtp(u) ? null : fail("Sign in first.", 401));
/** null = this user may write. Asked first by every write below. */
export const writeBlock = (u: GtpUser): Fail | null => viewBlock(u) ?? (mayWriteGtp(u) ? null : fail(NO_GTP_WRITE, 403));

const UTC_NOW = `(now() AT TIME ZONE 'UTC')`; // the timestamps are without zone and hold UTC, as Prisma writes them
const NEW_ID = `gen_random_uuid()::text`;
const json = (v: unknown) => JSON.stringify(v ?? null).replaceAll("\\u0000", ""); // jsonb refuses a NUL, and PDF text can carry one

// ---------------------------------------------------------------- fields and title block
const FIELDS: Record<string, string> = { loiNo: "loiNo", project: "Project" };

export async function saveField(db: Db, user: GtpUser, id: string, field: string, value: unknown): Promise<{ ok: true } | Fail> {
  const no = writeBlock(user);
  if (no) return no;
  if (!Object.hasOwn(FIELDS, field)) return fail("This column cannot be changed here.");
  if (typeof value !== "string" || value.length > 500) return fail("500 characters at most.");
  const r = await db.query(`UPDATE gtp_docket SET "${FIELDS[field]}" = $2, "updatedAt" = ${UTC_NOW} WHERE "id" = $1 RETURNING "id"`, [String(id), value.trim()]);
  return r.rows.length ? { ok: true } : fail("Docket not found.", 404);
}

export const TITLE_MODES = ["standard", "custom", "none"] as const;
export const TITLE_ROWS_MAX = 12;

/** The custom rows are kept when the mode moves away from "custom", as in the old app. */
export async function saveTitleBlock(db: Db, user: GtpUser, id: string, mode: unknown, rows: unknown): Promise<{ ok: true } | Fail> {
  const no = writeBlock(user);
  if (no) return no;
  if (!(TITLE_MODES as readonly unknown[]).includes(mode)) return fail("Unknown title block type.");
  const clean = (Array.isArray(rows) ? rows : [])
    .map((r) => ({ label: String(r?.label ?? "").trim().slice(0, 200), value: String(r?.value ?? "").trim().slice(0, 500) }))
    .filter((r) => r.label || r.value);
  if (clean.length > TITLE_ROWS_MAX) return fail(`${TITLE_ROWS_MAX} rows at most.`);
  const r = await db.query(
    `UPDATE gtp_docket SET "titleBlockMode" = $2::text, "titleBlockCustomRows" = CASE WHEN $2::text = 'custom' THEN $3::jsonb ELSE "titleBlockCustomRows" END, "updatedAt" = ${UTC_NOW}
     WHERE "id" = $1 RETURNING "id"`,
    [String(id), mode, json(clean)],
  );
  return r.rows.length ? { ok: true } : fail("Docket not found.", 404);
}

// ---------------------------------------------------------------- Excel files
export const GTP_FILES_PER_UPLOAD = 20;
const docketExists = async (db: Db, id: string) => (await db.query(`SELECT 1 FROM gtp_docket WHERE "id" = $1`, [id])).rows.length > 0;

/** Before the browser is given a token to put one file in the store (app/api/gtp/upload). null = go ahead. */
export async function uploadBlock(db: Db, user: GtpUser, pathname: string): Promise<Fail | null> {
  const no = writeBlock(user);
  if (no) return no;
  const where = parseGtpFilePath(pathname);
  if (!where) return fail("Only .xlsx and .xls files, under the docket's own folder.");
  return (await docketExists(db, where.recordId)) ? null : fail("Docket not found.", 404);
}

/** Records files the browser has put in the store. `info` reads the store: a file that is not there is not recorded. */
export async function addFiles(
  db: Db,
  user: GtpUser,
  id: string,
  files: unknown,
  info: (pathname: string) => Promise<{ size: number; contentType: string } | null>,
): Promise<{ ok: true; files: { id: string; name: string }[] } | Fail> {
  const no = writeBlock(user);
  if (no) return no;
  if (!Array.isArray(files) || !files.length || files.length > GTP_FILES_PER_UPLOAD) return fail(`Add 1 to ${GTP_FILES_PER_UPLOAD} files.`);
  if (!(await docketExists(db, String(id)))) return fail("Docket not found.", 404);
  const rows: { i: number; name: string; url: string; type: string; size: number }[] = [];
  for (const f of files as { pathname?: unknown; name?: unknown }[]) {
    const pathname = String(f?.pathname ?? "");
    const name = String(f?.name ?? "").slice(0, 200);
    if (parseGtpFilePath(pathname)?.recordId !== id) return fail("A file was stored in the wrong place. Try again.");
    if (!isExcelName(name)) return fail(`Only .xlsx and .xls files are supported: ${name}`);
    const stored = await info(pathname);
    if (!stored) return fail("A file did not reach the store. Try again.");
    if (stored.size > GTP_FILE_MAX_BYTES) return fail(`${name} is larger than ${GTP_FILE_MAX_BYTES / 1024 / 1024} MB.`);
    rows.push({ i: rows.length, name, url: pathname, type: stored.contentType, size: stored.size });
  }
  // Upload order is the order of the tables in the document (read by "createdAt", then "id"): each file is a millisecond after the one before.
  const made = await db.query(
    `INSERT INTO gtp_attachment ("id", "recordId", "name", "url", "type", "size", "createdAt", "updatedAt")
     SELECT ${NEW_ID}, $1, r."name", r."url", r."type", r."size", ${UTC_NOW} + r."i" * interval '1 millisecond', ${UTC_NOW}
     FROM json_to_recordset($2::json) AS r("i" int, "name" text, "url" text, "type" text, "size" int) ORDER BY r."i"
     RETURNING "id", "name", "url"`,
    [id, json(rows)],
  );
  const out = rows.map((f) => made.rows.find((m: { url: string }) => m.url === f.url)).map((m: { id: string; name: string }) => ({ id: m.id, name: m.name }));
  return { ok: true, files: out };
}

/** Drops a file from a docket: its row, then its file in the store (a Drive file of the old app is left where it is). */
export async function removeFile(db: Db, user: GtpUser, attachmentId: string, remove: (pathname: string) => Promise<unknown>): Promise<{ ok: true } | Fail> {
  const no = writeBlock(user);
  if (no) return no;
  const r = await db.query(`DELETE FROM gtp_attachment WHERE "id" = $1 RETURNING "url"`, [String(attachmentId)]);
  if (!r.rows.length) return fail("File not found.", 404);
  const url = String(r.rows[0].url);
  if (isGtpFilePath(url)) await remove(url).catch((e) => console.error("[GTP] file not removed from the store:", url, e));
  return { ok: true };
}

/** Where a signed-in reader gets a docket file from: the store path, or the old app's Drive link. */
export async function fileOf(db: Db, user: GtpUser, attachmentId: string): Promise<{ ok: true; name: string; url: string; type: string | null } | Fail> {
  const no = viewBlock(user);
  if (no) return no;
  const r = await db.query(`SELECT "name", "url", "type" FROM gtp_attachment WHERE "id" = $1`, [String(attachmentId)]);
  return r.rows.length ? { ok: true, ...r.rows[0] } : fail("File not found.", 404);
}

/** Clears the Real GTP list and its comparisons, then lists the GTP sheet's Drive files (lib/gtp/real-sheet.ts). A write: edit.gtp. */
export async function reloadReal(db: Db, user: GtpUser, read: () => Promise<RealGtp[]>): Promise<{ ok: true } | Fail> {
  const no = writeBlock(user);
  if (no) return no;
  await replaceRealGtpsFromSheet(db, await read());
  return { ok: true };
}

/** Only the Real GTP files listed from the GTP sheet (lib/gtp/real-sheet.ts) may be opened from Drive, not any Drive file. */
export async function realGtpBlock(db: Db, user: GtpUser, id: string): Promise<Fail | null> {
  const file = await realGtpFile(db, user, id);
  return file.ok ? null : file;
}

/** The same check, with the file's name as the daily job listed it (the preview is chosen by it). */
export async function realGtpFile(db: Db, user: GtpUser, id: string): Promise<{ ok: true; name: string } | Fail> {
  const no = viewBlock(user);
  if (no) return no;
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(id)) return fail("Bad attachment id.");
  const r = await db.query(`SELECT "name" FROM gtp_smartsheet_file WHERE "id" = $1`, [id]);
  return r.rows.length ? { ok: true, name: String(r.rows[0].name ?? "") } : fail("Not a GTP file from the last refresh.", 404);
}

// ---------------------------------------------------------------- compare: the Real GTP file against the AUTO GTP draft
export const COMPARE_MIGRATION = "20261214210000_gtp_compare";
export const COMPARE_NO_TABLE = `Comparisons cannot be kept yet: the gtp_compare table is not in this database. The migration ${COMPARE_MIGRATION} has to be applied first.`;
// A Word or an Excel file is read by code; any other file (PDF, scan, picture, .doc …) by the AI (lib/gtp/read-any.ts), user 15-Dec-26.
const isWordFile = (name: string) => /\.docx$/i.test(name.trim());

/** The comparison shown for a docket: the newest one. `stale`: a newer draft has been made since. */
export type GtpCompare = { id: string; fileId: string; fileName: string; summary: CompareSummary; createdAt: string; createdBy: string | null; stale: boolean };
const compareTable = async (db: Db) => (await db.query(`SELECT to_regclass('gtp_compare') IS NOT NULL AS "ok"`)).rows[0]?.ok === true;
const NEWEST_DRAFT = `SELECT x."id" FROM gtp_auto_run x WHERE x."recordId" = $1 AND x."status" = 'done' ORDER BY x."createdAt" DESC LIMIT 1`;

/** A signed-in reader's view of the docket's stored comparison (null: none has been run). */
export async function compareInfo(db: Db, user: GtpUser, recordId: unknown): Promise<{ ok: true; compare: GtpCompare | null } | Fail> {
  const no = viewBlock(user);
  if (no) return no;
  if (!(await compareTable(db))) return fail(COMPARE_NO_TABLE, 503);
  const r = await db.query(
    `SELECT c."id", c."fileId", c."fileName", c."summary", to_char(c."createdAt", 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS "createdAt", c."createdBy", c."runId" IS DISTINCT FROM (${NEWEST_DRAFT}) AS "stale"
     FROM gtp_compare c WHERE c."recordId" = $1 ORDER BY c."createdAt" DESC, c."id" DESC LIMIT 1`,
    [String(recordId ?? "")],
  );
  return { ok: true, compare: r.rows[0] ?? null };
}

/** The name of a file this docket may be compared with: its own Real GTP, its parallel docket's, or a pre-approved GTP of the
 *  Pre-approved GTP sheet (user, 16-Dec-26). null: none of these. */
async function comparableName(db: Db, recordId: string, fileId: string, nameOf: (fileId: string) => Promise<string>): Promise<string | null> {
  const own = (await db.query(
    `SELECT s."name" FROM gtp_smartsheet_file s JOIN gtp_docket d ON d."id" = $2
      WHERE s."id" = $1 AND (s."docketNumber" = d."docketNumber" OR s."docketNumber" IN (SELECT e.smartsheet_docket_no FROM enquiry e WHERE e.docket_no = d."docketNumber"))`, [fileId, recordId])).rows[0];
  if (own) return String(own.name ?? "");
  const pre = await db.query(`SELECT data->>'GTP ATTACHMENT' AS "link" FROM sheet_snapshot WHERE sheet_key = 'PRE_APPROVED_GTP' AND strpos(data->>'GTP ATTACHMENT', $1) > 0`, [fileId]);
  return pre.rows.some((r) => driveIdOf(String(r.link)) === fileId) ? nameOf(fileId) : null;
}

/**
 * Compares one Real GTP file of the docket with its newest finished draft and keeps the result. A write (it adds a row and
 * downloads a file), so it asks for the edit.gtp right. `load` reads the file from Smartsheet, or gives null when it is too large.
 */
export async function runCompare(
  db: Db,
  user: GtpUser,
  body: Record<string, unknown>,
  load: (fileId: string, maxBytes: number) => Promise<Uint8Array | null>,
  readAny: (name: string, bytes: Uint8Array) => Promise<DocxBlock[]> = readAnyGtp,
  pair: (real: string[], auto: string[]) => Promise<Record<string, string>> = pairLabels,
  same: (list: { label: string; real: string; auto: string }[]) => Promise<number[]> = sameValues,
  nameOf: (fileId: string) => Promise<string> = driveFileName,
): Promise<{ ok: true; compare: GtpCompare } | Fail> {
  const no = writeBlock(user);
  if (no) return no;
  const { recordId, fileId } = body;
  if (!recordId || typeof recordId !== "string" || typeof fileId !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(fileId)) return fail("Missing recordId or fileId");
  if (!(await compareTable(db))) return fail(COMPARE_NO_TABLE, 503);
  const name = await comparableName(db, recordId, fileId, nameOf);
  if (name === null) return fail("Not a Real GTP file of this docket from the last refresh.", 404);
  const run = (await db.query(`SELECT r."id", r."result" FROM gtp_auto_run r WHERE r."id" = (${NEWEST_DRAFT})`, [recordId])).rows[0];
  if (!run) return fail("This docket has no finished AUTO GTP draft yet. Run AUTO GTP first.", 409);
  const bytes = await load(fileId, DOCX_MAX_BYTES);
  if (!bytes) return fail("This file is too large to compare here.", 413);
  let real;
  try {
    real = realGtpRows(isSheetFile(name) ? xlsxBlocks(bytes) : isWordFile(name) ? await docxBlocks(bytes) : await readAny(name, bytes));
  } catch (e) {
    if (isSheetFile(name) || isWordFile(name)) return fail(`This ${isSheetFile(name) ? "Excel" : "Word"} file could not be read.`, 422);
    return fail(`This file could not be read.${e instanceof Error && e.message ? ` ${e.message}` : ""}`, 422);
  }
  if (!real.length) return fail("No GTP table was found in this file: it needs a table with a Description column and a Required, Offered or Guaranteed value column.", 422);
  const draft = typeof run.result === "string" ? JSON.parse(run.result) : run.result;
  // Labels worded differently on the two sides ("Name of manufacturer" / "Manufacturer") are paired by the AI; only the
  // labels without an exact partner are sent. If that fails the comparison still runs, on exact labels, and says so.
  const autoLabels: string[] = (Array.isArray(draft?.items) ? draft.items : []).flatMap((i: { values?: { particulars?: unknown }[] }) => (Array.isArray(i?.values) ? i.values : []).map((v) => String(v?.particulars ?? "")));
  const autoKeys = new Set(autoLabels.map(labelKey));
  const realKeys = new Set(real.map((r) => labelKey(r.description)));
  const realOpen = [...new Set(real.map((r) => r.description))].filter((d) => !autoKeys.has(labelKey(d)));
  const autoOpen = [...new Set(autoLabels)].filter((d) => d && !realKeys.has(labelKey(d)));
  let aliases: Record<string, string> = {};
  let pairNote = "";
  try {
    aliases = realOpen.length && autoOpen.length ? await pair(realOpen, autoOpen) : {};
  } catch (e) {
    console.error("[GTP] compare: row pairing:", e);
    pairNote = "Rows worded differently could not be paired this time: only rows with the same wording are compared. Compare again to retry.";
  }
  let { rows, summary } = compareGtp(real, draft, aliases);
  // Values the code finds different but that say the same thing in other words ("1.1 KV" / "1100 V") are matches, and so
  // are not shown (user, 15-Dec-26). The AI is asked about those pairs only; if it fails, they stay as differences.
  const differ = rows.filter((r) => r.result === "Different").map((r) => ({ label: r.particulars, real: r.offered || r.required, auto: r.auto }));
  try {
    const alike = differ.length ? await same(differ) : [];
    if (alike.length) ({ rows, summary } = compareGtp(real, draft, aliases, new Set(alike.map((i) => valueKey(differ[i].auto, differ[i].real)))));
  } catch (e) {
    console.error("[GTP] compare: value check:", e);
    summary.notes.unshift("Values that say the same in other words could not be checked this time: they are shown as different. Compare again to retry.");
  }
  if (pairNote) summary.notes.unshift(pairNote);
  await db.query(
    `INSERT INTO gtp_compare ("id", "recordId", "fileId", "fileName", "runId", "summary", "rows", "createdBy", "createdAt") VALUES (${NEW_ID}, $1, $2, $3, $4, $5::jsonb, $6::jsonb, $7, ${UTC_NOW})`,
    [recordId, fileId, name, run.id, json(summary), json(rows), user!.email],
  );
  const made = await compareInfo(db, user, recordId);
  return made.ok && made.compare ? { ok: true, compare: made.compare } : fail("The comparison could not be saved.", 500);
}

// ---------------------------------------------------------------- generate
const SOURCES: GtpSource[] = ["excel", "auto", "auto-draft"];
type Generate = (recordId: string, format: "docx" | "pdf", orientation: "portrait" | "landscape", source: GtpSource) => Promise<GenerateResult>;
const orientationOf = (v: unknown) => (v === "landscape" ? "landscape" : "portrait");

/** Builds the document and takes the next version number, so it is a write. */
export async function generateDoc(user: GtpUser, body: Record<string, unknown>, generate: Generate): Promise<(GenerateResult & { ok: true; format: "docx" | "pdf" }) | Fail> {
  const no = writeBlock(user);
  if (no) return no;
  if (!body.recordId || typeof body.recordId !== "string") return fail("Missing recordId");
  const format = body.format === "pdf" ? "pdf" : "docx";
  const result = await generate(body.recordId, format, orientationOf(body.orientation), SOURCES.includes(body.source as GtpSource) ? (body.source as GtpSource) : "excel");
  return result.ok ? { ...result, format } : result;
}

// ---------------------------------------------------------------- AUTO GTP
export type GtpRun = { id: string; recordId: string; status: "running" | "done" | "failed"; step: string | null; message: string | null; counts: unknown; hasDraft: boolean };

/** The docket's latest run. One still "running" after GTP_RUN_STALE_MINUTES stopped with its server and reads as failed. */
export async function latestRun(db: Db, recordId: string): Promise<GtpRun | null> {
  const stale = `r."status" = 'running' AND r."createdAt" < ${UTC_NOW} - interval '${GTP_RUN_STALE_MINUTES} minutes'`;
  const r = await db.query(
    `SELECT r."id", r."recordId", CASE WHEN ${stale} THEN 'failed' ELSE r."status" END AS "status", r."step",
       CASE WHEN ${stale} THEN 'The run stopped before it finished. Start it again.' ELSE r."message" END AS "message", r."counts",
       EXISTS (SELECT 1 FROM gtp_auto_run x WHERE x."recordId" = r."recordId" AND x."status" = 'done') AS "hasDraft"
     FROM gtp_auto_run r WHERE r."recordId" = $1 ORDER BY r."createdAt" DESC LIMIT 1`,
    [String(recordId)],
  );
  return r.rows[0] ?? null;
}

/** `items`: the docket's lines when they are not in a Smartsheet item list (app dockets); `onlyCodes`: make the GTP of these ERP codes only
 *  (a GTP asked for one item line, Puja 15-Dec-26). */
export type AutoJob = { runId: string; recordId: string; record: { docketNumber: string; utility: string; items?: ErpItem[]; onlyCodes?: string[] } };

/** Starts a run; a second click while one is running returns that one (`job` null: nothing to start). */
export async function startAutoRun(db: Db, user: GtpUser, recordId: unknown, opts: { items?: ErpItem[]; onlyCodes?: string[] } = {}): Promise<{ ok: true; run: GtpRun; job: AutoJob | null } | Fail> {
  const no = writeBlock(user);
  if (no) return no;
  if (!recordId || typeof recordId !== "string") return fail("Missing recordId");
  const record = (await db.query(`SELECT "docketNumber", "utility" FROM gtp_docket WHERE "id" = $1`, [recordId])).rows[0];
  if (!record?.docketNumber) return fail("Record has no docket number", 404);
  const current = await latestRun(db, recordId);
  if (current?.status === "running") return { ok: true, run: current, job: null };
  const made = await db.query(`INSERT INTO gtp_auto_run ("id", "recordId", "step", "startedBy", "createdAt") VALUES (${NEW_ID}, $1, $3, $2, ${UTC_NOW}) RETURNING "id"`,
    [recordId, user!.email, opts.onlyCodes?.length ? `Starting (item ${opts.onlyCodes.join(", ")})` : "Starting"]);
  const run = (await latestRun(db, recordId))!;
  return { ok: true, run, job: { runId: made.rows[0].id, recordId, record: { docketNumber: record.docketNumber, utility: record.utility ?? "", ...(opts.items ? { items: opts.items } : {}), ...(opts.onlyCodes?.length ? { onlyCodes: opts.onlyCodes } : {}) } } };
}

type Build = (record: AutoJob["record"], onStep: (step: string) => Promise<void>, previous?: never) => Promise<{ counts: unknown; pages: unknown; [k: string]: unknown }>;

/** The run itself, after the response (app/api/gtp/auto). It never throws: the outcome is written on the run's row. */
export async function runAuto(db: Db, job: AutoJob, build: Build): Promise<void> {
  const save = (sql: string, params: unknown[] = []) => db.query(`UPDATE gtp_auto_run SET ${sql} WHERE "id" = $1`, [job.runId, ...params]).then(() => {}, (e) => console.error("[AutoGTP] save failed", e));
  try {
    // What the AI already read for this docket is not paid for again.
    const earlier = await db.query(`SELECT "result"->'aiCache' AS "cache" FROM gtp_auto_run WHERE "recordId" = $1 AND "status" = 'done' ORDER BY "createdAt" DESC LIMIT 1`, [job.recordId]);
    const { counts, pages, ...result } = await build(job.record, (step) => save(`"step" = $2`, [step]), (earlier.rows[0]?.cache ?? undefined) as never);
    await db.query(
      `UPDATE gtp_auto_run SET "status" = 'done', "step" = NULL, "counts" = $2::jsonb, "result" = $3::jsonb, "pages" = $4::jsonb, "finishedAt" = ${UTC_NOW} WHERE "id" = $1`,
      [job.runId, json(counts), json(result), json(pages)],
    );
  } catch (error) {
    console.error("[AutoGTP] run failed", error);
    await save(`"status" = 'failed', "message" = $2, "finishedAt" = ${UTC_NOW}`, [error instanceof Error ? error.message.slice(0, 500) : "Unknown error"]);
  }
}

// ---------------------------------------------------------------- review: PDF mailed for review -> approved -> the same PDF mailed to the client
export type GtpMailOut = { to: string; cc: string; subject: string; message: string; pdf: Uint8Array; fileName: string };
export type ReviewDeps = { generate: Generate; send: (mail: GtpMailOut) => Promise<string | null> };
export type ReviewRow = { stage: "review" | "approved" | "client"; version: number; sentTo: string | null };

const EMAIL = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;
/** "a@x.com; b@y.com" -> "a@x.com, b@y.com"; null when any address is malformed. */
function cleanAddresses(raw: unknown): string | null {
  const list = String(raw ?? "").split(/[,;]/).map((s) => s.trim()).filter(Boolean);
  return list.every((a) => EMAIL.test(a)) ? list.join(", ") : null;
}

/** One step of the review flow. A mail goes out only from here, on a person's click (actions "review" and "client"). */
export async function reviewStep(db: Db, user: GtpUser, body: Record<string, unknown>, deps: ReviewDeps): Promise<{ ok: true; review: ReviewRow } | Fail> {
  const no = writeBlock(user);
  if (no) return no;
  const { recordId, action } = body;
  if (!recordId || typeof recordId !== "string" || (action !== "review" && action !== "approve" && action !== "client")) return fail("Missing recordId or unknown action");
  try {
    // Read first: without the gtp_mail table this fails before any mail goes out.
    const latest: { stage: string; version: number } | undefined = (
      await db.query(`SELECT "stage", "version" FROM gtp_mail WHERE "recordId" = $1 ORDER BY "createdAt" DESC, ("stage" = 'client') DESC, ("stage" = 'approved') DESC LIMIT 1`, [recordId]).catch(() => {
        throw new Error("Could not read the review history. If the gtp_mail table is not created yet, apply the GTP migration.");
      })
    ).rows[0];

    const done = async (d: { stage: ReviewRow["stage"]; version: number; sentTo?: string; cc?: string; messageId?: string | null; fileName?: string; pdf?: Uint8Array }) => {
      try {
        const r = await db.query(
          `INSERT INTO gtp_mail ("id", "recordId", "byUser", "stage", "version", "sentTo", "cc", "messageId", "fileName", "pdf", "createdAt")
           VALUES (${NEW_ID}, $1, $2, $3, $4, $5, $6, $7, $8, $9, ${UTC_NOW}) RETURNING "stage", "version", "sentTo"`,
          [recordId, user!.email, d.stage, d.version, d.sentTo ?? null, d.cc ?? null, d.messageId ?? null, d.fileName ?? null, d.pdf ?? null],
        );
        return { ok: true as const, review: r.rows[0] as ReviewRow };
      } catch (error) {
        console.error("[Review] Could not save step:", error);
        // Say so plainly: a retry would mail the same people twice.
        return fail(d.sentTo ? `The mail was sent to ${d.sentTo}, but its status could not be saved. Do not send it again.` : "The status could not be saved", 500);
      }
    };

    if (action === "approve") {
      if (latest?.stage !== "review") return fail("Nothing is waiting for approval on this docket");
      return done({ stage: "approved", version: latest.version });
    }

    const to = cleanAddresses(body.to);
    const cc = cleanAddresses(body.cc);
    const subject = String(body.subject ?? "").trim();
    const message = String(body.message ?? "").trim();
    if (!to || cc === null) return fail("Check the To / CC addresses");
    if (!subject || !message) return fail("Subject and message are required");

    if (action === "review") {
      // The internal draft is never mailed.
      const result = await deps.generate(recordId, "pdf", orientationOf(body.orientation), body.source === "auto" ? "auto" : "excel");
      if (!result.ok) return result;
      const pdf = new Uint8Array(result.buffer);
      const messageId = await deps.send({ to, cc, subject, message, pdf, fileName: result.filename });
      return done({ stage: "review", version: result.version, sentTo: to, cc, messageId, fileName: result.filename, pdf });
    }

    // action === "client": only the PDF that was reviewed and approved may go out.
    if (latest?.stage !== "approved" && latest?.stage !== "client") return fail("This GTP is not approved yet");
    const reviewed = (await db.query(`SELECT "pdf", "fileName" FROM gtp_mail WHERE "recordId" = $1 AND "stage" = 'review' AND "version" = $2 ORDER BY "createdAt" DESC LIMIT 1`, [recordId, latest.version])).rows[0];
    if (!reviewed?.pdf) return fail("The approved PDF was not found. Send it for review again.", 409);
    const messageId = await deps.send({ to, cc, subject, message, pdf: reviewed.pdf, fileName: reviewed.fileName || `GTP_v${latest.version}.pdf` });
    return done({ stage: "client", version: latest.version, sentTo: to, cc, messageId });
  } catch (error) {
    console.error("[Review] Failed:", error);
    return fail(error instanceof Error ? error.message : "Review step failed", 500);
  }
}

function toHtml(message: string): string {
  const escaped = message.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\r?\n/g, "<br>");
  return `<div style="font-family:Arial,sans-serif;font-size:14px">${escaped}</div>`;
}

/** The old app's n8n mail webhook, kept as it was (N8N_GTP_MAIL_WEBHOOK_URL, N8N_GTP_MAIL_KEY). Called only by reviewStep. */
export async function sendGtpMail(mail: GtpMailOut): Promise<string | null> {
  const url = gtpEnv("N8N_MAIL_WEBHOOK_URL") ?? process.env.N8N_GTP_MAIL_WEBHOOK_URL;
  const key = gtpEnv("N8N_MAIL_KEY") ?? process.env.N8N_GTP_MAIL_KEY;
  if (!url || !key) throw new Error("Mail is not set up: GTP_N8N_MAIL_WEBHOOK_URL / GTP_N8N_MAIL_KEY are not set");
  const form = new FormData();
  form.append("type", "gtp");
  form.append("to", mail.to);
  form.append("cc", mail.cc);
  form.append("subject", mail.subject);
  form.append("html", toHtml(mail.message));
  form.append("attachment", new Blob([new Uint8Array(mail.pdf)], { type: "application/pdf" }), mail.fileName);
  let res: Response;
  try {
    res = await fetch(url, { method: "POST", headers: { "x-api-key": key }, body: form, signal: AbortSignal.timeout(90_000) });
  } catch {
    throw new Error("The mail service did not answer. Check Sent mail before trying again.");
  }
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.success) throw new Error(data?.error || `Mail service answered ${res.status}`);
  return data.messageId ?? null;
}

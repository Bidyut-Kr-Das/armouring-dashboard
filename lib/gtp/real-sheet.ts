// The Real GTPs (user, 15-Dec-26): the Smartsheet list was wrong, so they now come from the sheet "GTP vs Docket Map"
// (Docket, …, "Drive GTP file", "Drive link"), matched to our dockets by docket number. Only rows with a Drive link count.
// The files sit in a Drive folder shared with the app's service account (TENDER_GOOGLE_CLIENT_EMAIL), which reads them.
// And from the Pre-approved GTP sheet (user, 17-Dec-26), Approved and Un Approved rows alike: by the docket number in the file's
// name ("GTP-13499 - ....xlsx"), else in the sheet's Contract Number column ("21783", "ENQ-19556-25-26"), when the utility is the docket's too.
// The sheet has only Drive links: a file's name is known once the file is shared with the service account.
// And from the Mail Documents sheet (user, 21-Dec-26), tab "→ Asmita Mallick": Laser mail attachments of type GTP that are already on Drive,
// under the docket of the row's Docket no., else of its mail thread (tab THREAD REFS), else the ENQ / docket no. written in its subject or file name.
// gtp_smartsheet_file keeps the list: id = the Drive file id (the table name is the old app's).
import { google } from "googleapis";
import { sameUtility } from "../tables/utility.ts";
import { inTransaction, type Db } from "../tender/sql.ts";
import config from "../tender/sync/sheets.config.json" with { type: "json" };

export const REAL_GTP_SHEET = process.env.GTP_REAL_SHEET_ID || "1dKcyG5iacaw0SqTgid4PRDnxuNQzXSQGcZVH39lKw18";
export const isDriveId = (id: string) => /^[A-Za-z0-9_-]{20,}$/.test(id);
export const driveIdOf = (link: string) => link.match(/(?:drive|docs)\.google\.com\/.*?(?:\/d\/|[?&]id=)([A-Za-z0-9_-]{20,})/)?.[1] ?? null;
/** "ENQ-22391-25-26", "22391" -> "22391": the docket's own number. */
export const docketNo = (s: unknown) => String(s ?? "").match(/(?:^|ENQ-?)\s*(\d{3,})/i)?.[1] ?? "";

/** `other`: a second docket number to try; `utility`: the docket must be of this utility (unless it has none). */
export type RealGtp = { docket: string; name: string; driveId: string; other?: string; utility?: string };

/** "GTP-13499 - Sudipta Koley.xlsx", "Rev GTP- 16527 RC 21.pdf" -> the docket number after GTP (or ENQ); "" when there is none. */
export const fileDocketNo = (name: string) => name.match(/(?:GTP|ENQ)[^0-9a-z]*(\d{4,6})(?!\d)/i)?.[1] ?? "";

/** The Pre-approved GTP sheet's rows (header row first). `names`: the files' own names in Drive, by id. */
export function preApprovedOf(values: unknown[][], names: Map<string, string>): RealGtp[] {
  const [head = [], ...rows] = values;
  const col = (h: string) => {
    const i = head.findIndex((x) => String(x ?? "").trim().toUpperCase() === h);
    if (i < 0) throw new Error(`The Pre-approved GTP sheet has no ${h} column`);
    return i;
  };
  const link = col("GTP ATTACHMENT"), status = col("APPROVAL STATUS"), contract = col("CONTRACT NUMBER"), utility = col("UTILITY"), item = col("ITEM NAME");
  return rows.flatMap((r) => {
    const cell = (i: number) => String(r[i] ?? "").trim();
    const driveId = driveIdOf(cell(link));
    const file = names.get(driveId ?? "") ?? "";
    const typed = cell(contract).match(/^(?:ENQ\s*-?\s*)?(\d{4,6})(?:\s*-?\s*\d{2}-\d{2})?$/i)?.[1] ?? "";
    const docket = fileDocketNo(file) || typed;
    if (!driveId || !docket) return [];
    const word = /^approved$/i.test(cell(status)) ? "Approved" : "Unapproved";
    return [{ docket, other: typed, driveId, utility: cell(utility), name: `${word} - ${file || `GTP ${docket} ${cell(item)}`.trim()}` }];
  });
}

const ENQ_NO = /(?:ENQ|DOCKET(?:\s*(?:ID|NO\.?))?)[\s\-_:#]*(\d{4,6})(?!\d)/gi;
const enqNos = (s: string) => [...new Set([...s.matchAll(ENQ_NO)].map((m) => m[1]))];

/**
 * The Mail Documents tab (a title row, then the header row) as Real GTPs: Laser rows of type GTP with a Drive link and exactly one docket.
 * `threads`: mail id (the end of the Mail link) -> the dockets of its thread. A bare "GTP-12345" in a file name is not taken as a
 * docket here: this sheet has no utility to check it against. A file listed for several mails is given once.
 */
export function mailGtpsOf(values: unknown[][], threads: Map<string, string>): RealGtp[] {
  const at = values.findIndex((r) => r.some((c) => String(c ?? "").trim() === "File name"));
  if (at < 0) throw new Error("The Mail Documents tab has no File name column");
  const head = values[at].map((c) => String(c ?? "").trim());
  const col = (h: string) => {
    const i = head.indexOf(h);
    if (i < 0) throw new Error(`The Mail Documents tab has no ${h} column`);
    return i;
  };
  const company = col("Company"), type = col("Type"), status = col("Status"), file = col("File name"), subject = col("Mail subject"), docket = col("Docket no."), drive = col("Drive link"), mail = col("Mail link");
  const seen = new Set<string>();
  return values.slice(at + 1).flatMap((r) => {
    const cell = (i: number) => String(r[i] ?? "").trim();
    const driveId = driveIdOf(cell(drive));
    if (cell(company) !== "Laser" || cell(type) !== "GTP" || !driveId || seen.has(driveId)) return [];
    const nos = [docketNo(cell(docket)) ? [docketNo(cell(docket))] : [], enqNos(threads.get(cell(mail).split("/").pop() ?? "") ?? ""), enqNos(`${cell(subject)} ${cell(file)}`)].find((n) => n.length) ?? [];
    if (nos.length !== 1) return [];
    seen.add(driveId);
    return [{ docket: nos[0], driveId, name: `${cell(status) || "Unapproved"} - ${cell(file) || `GTP ${nos[0]}`}` }];
  });
}

/** The sheet's rows (header row first) as Real GTPs: by header name, so a moved column still reads. */
export function realGtpsOf(values: unknown[][]): RealGtp[] {
  const [head = [], ...rows] = values;
  const col = (re: RegExp) => head.findIndex((h) => re.test(String(h ?? "").trim()));
  const d = col(/^docket/i), n = col(/^drive gtp file/i), l = col(/^drive link/i);
  if (d < 0 || l < 0) throw new Error("The GTP sheet has no Docket or Drive link column");
  return rows.flatMap((r) => {
    const docket = docketNo(r[d]);
    const driveId = driveIdOf(String(r[l] ?? ""));
    return docket && driveId ? [{ docket, driveId, name: String(r[n] ?? "").trim() || `GTP ${docket}` }] : [];
  });
}

function auth(scope: string) {
  const email = process.env.TENDER_GOOGLE_CLIENT_EMAIL;
  const key = (process.env.TENDER_GOOGLE_PRIVATE_KEY ?? "").replace(/\\n/g, "\n").replace(/^"|"$/g, "");
  if (!email || !key) throw new Error("TENDER_GOOGLE_CLIENT_EMAIL / TENDER_GOOGLE_PRIVATE_KEY are not set");
  return new google.auth.JWT({ email, key, scopes: [scope] });
}

export async function readRealGtpSheet(): Promise<RealGtp[]> {
  const res = await google.sheets({ version: "v4", auth: auth("https://www.googleapis.com/auth/spreadsheets.readonly") }).spreadsheets.values.get({ spreadsheetId: REAL_GTP_SHEET, range: "A1:Z" });
  // Mail documents last: a file the two GTP sheets already list keeps their name and docket.
  return [...realGtpsOf(res.data.values ?? []), ...(await readPreApproved()), ...(await readMailGtps())];
}

async function readMailGtps(): Promise<RealGtp[]> {
  const sheet = config.googleSheets.find((s) => s.key === "MAIL_DOCUMENTS")!;
  const res = await google.sheets({ version: "v4", auth: auth("https://www.googleapis.com/auth/spreadsheets.readonly") }).spreadsheets.values.batchGet({ spreadsheetId: sheet.spreadsheetId, ranges: [`'${sheet.tabs[0].name}'!A1:M`, "'THREAD REFS'!A2:C"] });
  const [tab, refs] = (res.data.valueRanges ?? []).map((v) => v.values ?? []);
  return mailGtpsOf(tab ?? [], new Map((refs ?? []).filter((r) => r[2]).map((r) => [String(r[0]), String(r[2])])));
}

async function readPreApproved(): Promise<RealGtp[]> {
  const sheet = config.googleSheets.find((s) => s.key === "PRE_APPROVED_GTP")!;
  const res = await google.sheets({ version: "v4", auth: auth("https://www.googleapis.com/auth/spreadsheets.readonly") }).spreadsheets.values.get({ spreadsheetId: sheet.spreadsheetId, range: `'${sheet.tabs[0].name}'!A1:Z` });
  // Every GTP-named file shared with the account, 1000 a call: asking file by file took 2 minutes for 7,400.
  const drive = google.drive({ version: "v3", auth: auth("https://www.googleapis.com/auth/drive.readonly") });
  const names = new Map<string, string>();
  let pageToken: string | undefined;
  do {
    const page = (await drive.files.list({ q: "name contains 'GTP' and trashed = false", pageSize: 1000, pageToken, fields: "nextPageToken, files(id, name)", supportsAllDrives: true, includeItemsFromAllDrives: true })).data;
    for (const f of page.files ?? []) if (f.id && f.name) names.set(f.id, f.name);
    pageToken = page.nextPageToken ?? undefined;
  } while (pageToken);
  return preApprovedOf(res.data.values ?? [], names);
}

/** A Drive file that is not shared with the app's account. */
export class NotShared extends Error {}

const driveMeta = async (id: string) => {
  const drive = google.drive({ version: "v3", auth: auth("https://www.googleapis.com/auth/drive.readonly") });
  const meta = await drive.files.get({ fileId: id, fields: "name,size", supportsAllDrives: true }).catch((e) => {
    // Drive answers "File not found" for a file that is not shared with the account.
    if (Number(e?.code ?? e?.status) === 404) throw new NotShared(`The app cannot open this file in Google Drive. Share it, or its folder, with ${process.env.TENDER_GOOGLE_CLIENT_EMAIL} (Viewer), then try again.`);
    throw e;
  });
  return { drive, meta };
};

/** The file's own name in Drive: its extension says how it is read. */
export const driveFileName = async (id: string) => (await driveMeta(id)).meta.data.name ?? "";

/** A Real GTP file's bytes from Drive; null when larger than `max`. */
export async function driveFileBytes(id: string, max: number): Promise<Uint8Array | null> {
  const { drive, meta } = await driveMeta(id);
  if (Number(meta.data.size ?? 0) > max) return null;
  const res = await drive.files.get({ fileId: id, alt: "media", supportsAllDrives: true }, { responseType: "arraybuffer" });
  return new Uint8Array(res.data as ArrayBuffer);
}

/** Replaces the Real GTP list with the sheets' files under our dockets; a comparison goes only with its file. */
export async function replaceRealGtpsFromSheet(db: Db, files: RealGtp[]): Promise<{ listed: number; unmatched: string[] }> {
  const dockets = (await db.query(`SELECT DISTINCT btrim("docketNumber") AS d FROM gtp_docket WHERE coalesce(btrim("docketNumber"), '') <> ''`)).rows as { d: string }[];
  const byNo = new Map(dockets.map((r) => [docketNo(r.d), r.d]));
  const ours = (f: RealGtp) => byNo.get(f.docket) ?? byNo.get(f.other ?? "");
  const data = files.flatMap((f) => { const docketNumber = ours(f); return docketNumber ? [{ id: f.driveId, docketNumber, name: f.name, utility: f.utility ?? null }] : []; });
  let listed = 0;
  await inTransaction(db, async () => {
    const old = (await db.query(`DELETE FROM gtp_smartsheet_file RETURNING "id"`)).rows.map((r) => r.id);
    listed = (await db.query(
      `INSERT INTO gtp_smartsheet_file ("id", "docketNumber", "name") SELECT r."id", r."docketNumber", r."name" FROM json_to_recordset($1::json) AS r("id" text, "docketNumber" text, "name" text, "utility" text)
        WHERE r."utility" IS NULL OR EXISTS (SELECT 1 FROM gtp_docket d WHERE btrim(d."docketNumber") = r."docketNumber" AND (coalesce(btrim(d."utility"), '') = '' OR ${sameUtility('r."utility"', 'd."utility"')}))
        ON CONFLICT ("id") DO NOTHING RETURNING "id"`,
      [JSON.stringify(data)],
    )).rows.length;
    if ((await db.query(`SELECT to_regclass('gtp_compare') IS NOT NULL AS ok`)).rows[0]?.ok)
      await db.query(`DELETE FROM gtp_compare WHERE "fileId" = ANY($1::text[]) AND "fileId" NOT IN (SELECT "id" FROM gtp_smartsheet_file)`, [old]);
  });
  return { listed, unmatched: [...new Set(files.filter((f) => !ours(f)).map((f) => f.docket))] };
}

// The AI costing as a Google Sheet (Puja, 15-Dec-26): the costing team's format (team-format.ts) uploaded to Drive and converted, made
// on the first open of each run and kept (costing_run.drive_file_id). Every Laser user may view it (no download / copy for viewers);
// admin and management edit: Puja, Deepakji, Devesh ji and Akshat ji (COSTING_SHEET_EDITORS overrides the list).
// Needs: COSTING_SHEETS_FOLDER_ID (a folder in a shared drive the service account belongs to, or a folder of COSTING_DRIVE_USER) and a
// Google service account with Drive access (GOOGLE_SERVICE_ACCOUNT_* acting as COSTING_DRIVE_USER, else TENDER_GOOGLE_*).
import { Readable } from "node:stream";
import { google } from "googleapis";
import type { Db } from "../sql.ts";
import { readCostingRuns } from "./run.ts";
import { teamFormatWorkbook } from "./team-format.ts";

export const DEFAULT_EDITORS = ["puja.agarwal@laserpowerinfra.com", "deepak@laserpowerinfra.com", "devesh@laserpowerinfra.com", "akshat@laserpowerinfra.com"];
const DOMAIN = "laserpowerinfra.com";
const sheetUrl = (id: string) => `https://docs.google.com/spreadsheets/d/${id}/edit`;

export const driveAccount = () => (process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL ? process.env.COSTING_DRIVE_USER?.trim() || process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL : process.env.TENDER_GOOGLE_CLIENT_EMAIL) ?? "";

function driveClient() {
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL || process.env.TENDER_GOOGLE_CLIENT_EMAIL;
  const key = (process.env.GOOGLE_SERVICE_ACCOUNT_KEY || process.env.TENDER_GOOGLE_PRIVATE_KEY)?.replace(/\\n/g, "\n");
  const subject = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL ? process.env.COSTING_DRIVE_USER?.trim() || undefined : undefined;
  if (!email || !key) return null;
  return google.drive({ version: "v3", auth: new google.auth.JWT({ email, key, scopes: ["https://www.googleapis.com/auth/drive"], subject }) });
}

export type SheetResult = { url: string } | { error: string; xlsx?: Buffer; name?: string };

/** The run's Google Sheet, made now if it has none. Without Drive set up: the team-format workbook to download, and why. */
export async function costingDriveSheet(db: Db, runId: string): Promise<SheetResult> {
  const held = (await db.query("SELECT drive_file_id, docket_no, revision FROM costing_run WHERE id::text = $1", [runId])).rows[0];
  if (!held) return { error: "Costing run not found" };
  if (held.drive_file_id) return { url: sheetUrl(held.drive_file_id) };
  const [run] = await readCostingRuns(db, "id", runId);
  const { buffer } = await teamFormatWorkbook(run);
  const name = `AI Costing - ${run.docket_no} - Rev ${run.revision}`;
  // Default: Puja's folder "AI Costing Sheets - Laser (team format)" (made 15-Dec-26); the service account needs edit access to it.
  const folder = process.env.COSTING_SHEETS_FOLDER_ID?.trim() || "1Ot2eFT1y6rZJ0OVx3jR9hOIPF94t3zdp";
  const drive = driveClient();
  if (!folder || !drive) return { error: `Google Drive is not set up for costing sheets (${!folder ? "COSTING_SHEETS_FOLDER_ID" : "service account"} missing): the sheet is downloaded instead`, xlsx: buffer, name };
  try {
    const file = await drive.files.create({
      requestBody: { name, parents: [folder], mimeType: "application/vnd.google-apps.spreadsheet", copyRequiresWriterPermission: true },
      media: { mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", body: Readable.from(buffer) },
      fields: "id", supportsAllDrives: true,
    });
    const id = file.data.id!;
    const editors = (process.env.COSTING_SHEET_EDITORS?.split(",").map((s) => s.trim()).filter(Boolean)) ?? DEFAULT_EDITORS;
    await drive.permissions.create({ fileId: id, supportsAllDrives: true, requestBody: { type: "domain", domain: DOMAIN, role: "reader", allowFileDiscovery: false } });
    for (const emailAddress of editors) {
      await drive.permissions.create({ fileId: id, supportsAllDrives: true, sendNotificationEmail: false, requestBody: { type: "user", role: "writer", emailAddress } });
    }
    await db.query("UPDATE costing_run SET drive_file_id = $2 WHERE id::text = $1", [runId, id]);
    return { url: sheetUrl(id) };
  } catch (e) {
    return { error: `Could not make the Google Sheet as ${driveAccount()} (${(e as Error).message}): the sheet is downloaded instead`, xlsx: buffer, name };
  }
}

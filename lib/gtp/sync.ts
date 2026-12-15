// What the old app's "Sync" button did (laser-gtp-generation app/api/records/route.ts POST), as a step of the tender daily
// job (lib/tender/sync/daily.ts): new dockets and changed docket details, and the list of GTP-named files on the Sales
// Enquiry rows. The old app read the Sales Enquiry sheet itself; here the sheet is already synced into `enquiry`, so the
// dockets come from that table (same sheet, same four fields). Only the attachment list is still asked from Smartsheet.
import { inTransaction, type Db } from "../tender/sql.ts";
import config from "../tender/sync/sheets.config.json" with { type: "json" };
import { gtpEnv } from "./env.ts";

/** Sales Enquiry 3: the sheet the tender sync fills `enquiry` from (enquiry.source_sheet_id). */
export const SALES_ENQUIRY_SHEET = config.smartsheet.find((s) => s.kind === "sales_enquiry")!.sheetId;

// The Sales Enquiry rows this app synced from Smartsheet ($1 = the sheet id). Dashboard-made enquiries (no Smartsheet row) are not dockets yet.
const FROM_ENQUIRY = `FROM enquiry e WHERE e.source_sheet_id = $1::bigint AND e.smartsheet_row_id IS NOT NULL AND btrim(e.docket_no) <> ''`;
// The old app stored a missing cell as '' (String(cell ?? "")).
const FIELDS = `coalesce(e.utility, ''), coalesce(e.party_name, ''), coalesce(e.project_name, ''), coalesce(e.enquiry_tender_no, '')`;
const UTC_NOW = `(now() AT TIME ZONE 'UTC')`; // "updatedAt" is a timestamp without zone holding UTC, as Prisma writes it

/** Adds the dockets the GTP list does not have yet and updates utility, party, project name and tender no. where they changed. */
export async function syncDockets(db: Db, sheetId: string): Promise<{ created: number; updated: number }> {
  const updated = await db.query(
    `UPDATE gtp_docket d SET "utility" = v.utility, "partyName" = v.party, "projectRefNo" = v.project, "enquiryTenderNo" = v.tender, "updatedAt" = ${UTC_NOW}
     FROM (SELECT btrim(e.docket_no) AS docket, coalesce(e.utility, '') AS utility, coalesce(e.party_name, '') AS party, coalesce(e.project_name, '') AS project, coalesce(e.enquiry_tender_no, '') AS tender ${FROM_ENQUIRY}) v
     WHERE btrim(d."docketNumber") = v.docket AND (d."utility", d."partyName", d."projectRefNo", d."enquiryTenderNo") IS DISTINCT FROM (v.utility, v.party, v.project, v.tender)
     RETURNING d."id"`,
    [sheetId],
  );
  const created = await db.query(
    `INSERT INTO gtp_docket ("id", "docketNumber", "utility", "partyName", "projectRefNo", "enquiryTenderNo", "updatedAt")
     SELECT DISTINCT ON (btrim(e.docket_no)) gen_random_uuid()::text, btrim(e.docket_no), ${FIELDS}, ${UTC_NOW} ${FROM_ENQUIRY}
       AND NOT EXISTS (SELECT 1 FROM gtp_docket d WHERE btrim(d."docketNumber") = btrim(e.docket_no))
     RETURNING "id"`,
    [sheetId],
  );
  return { created: created.rows.length, updated: updated.rows.length };
}

export type GtpAttachment = { id: string; name: string; rowId: number | string };

/** Replaces the Real GTP list: each GTP-named attachment, under the docket of the Sales Enquiry row it hangs on. */
export async function replaceRealGtps(db: Db, sheetId: string, files: GtpAttachment[]): Promise<number> {
  const rows = (await db.query(`SELECT e.smartsheet_row_id::text AS row, btrim(e.docket_no) AS docket ${FROM_ENQUIRY}`, [sheetId])).rows as { row: string; docket: string }[];
  const docketOfRow = new Map(rows.map((r) => [r.row, r.docket]));
  const data = files.flatMap(({ id, name, rowId }) => {
    const docketNumber = docketOfRow.get(String(rowId));
    return docketNumber ? [{ id, name, docketNumber }] : [];
  });
  await inTransaction(db, async () => {
    await db.query(`DELETE FROM gtp_smartsheet_file`);
    await db.query(
      `INSERT INTO gtp_smartsheet_file ("id", "docketNumber", "name") SELECT r."id", r."docketNumber", r."name" FROM json_to_recordset($1::json) AS r("id" text, "docketNumber" text, "name" text) ON CONFLICT ("id") DO NOTHING`,
      [JSON.stringify(data)],
    );
  });
  return data.length;
}

export interface GtpSyncResult { status: "ok" | "partial" | "failed"; reason?: string; created?: number; updated?: number; realGtps?: number }

/**
 * The daily step. `listFiles` reads Smartsheet (lib/gtp/auto/sources.ts fetchGtpAttachments, the attachments of the sheet
 * SMARTSHEET_SHEET_ID names); its failure does not stop the docket sync, as in the old app. The Real GTP list is only
 * rewritten from the Sales Enquiry sheet: files of another sheet match no row and would empty it.
 */
export async function runGtpSync(db: Db, listFiles: () => Promise<GtpAttachment[]>): Promise<GtpSyncResult> {
  const dockets = await syncDockets(db, SALES_ENQUIRY_SHEET);
  try {
    if (gtpEnv("SMARTSHEET_SHEET_ID") !== SALES_ENQUIRY_SHEET) throw new Error(`GTP_SMARTSHEET_SHEET_ID is not the Sales Enquiry sheet (${SALES_ENQUIRY_SHEET})`);
    return { status: "ok", ...dockets, realGtps: await replaceRealGtps(db, SALES_ENQUIRY_SHEET, await listFiles()) };
  } catch (err) {
    return { status: "partial", ...dockets, reason: `Dockets synced, but the Smartsheet GTP list was not refreshed: ${err instanceof Error ? err.message : String(err)}` };
  }
}

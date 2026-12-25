// Every pending docket gets its full document set made by the app itself (Puja, 25-Dec-26: "for every pending docket, even where it
// was not asked for, make the GTP, CSD and drum drawings, and populate the automatic costing sheet"). One batch:
//   1. CSD and drum drawing of every line (no AI; quick);
//   2. the AI costing's Google Sheet tab of the docket's latest costing (the costing itself is made by the auto-cost job);
//   3. the AI GTP of every line, a few dockets per batch (it reads the tender files with Claude, so it costs and takes minutes).
// Dockets are taken in the costing priority (Laser Tender, Purchase, Tender, Budgetary; newest first) and a docket whose documents are
// all current is passed over, so batch after batch walks the whole pending list and then only picks up new or changed dockets.
// At most one batch runs at a time (a 4.5-minute claim in sync_state).
import type { Db } from "./sql.ts";
import type { GtpUser } from "../gtp/desk.ts";
import { PENDING_WHERE } from "./pending.ts";
import { requestDocketDrawings } from "./item-docs.ts";
import { costingDriveSheet } from "./costing/drive-sheet.ts";
import { GTP_RULES } from "../gtp/auto/run.ts";

const JOB = "pending-docs";
/** The app's own login for these runs; the costing role holds the GTP / CSD right. */
export const AUTO_USER: GtpUser = { email: "auto-documents@laserpowerinfra.com", name: "Automatic (pending dockets)", role: "costing" };
/** Drawings made before the Laser drawing sheet and the conductor / IS fallbacks (16-Dec-26) are made again. */
export const DRAWINGS_FROM = "2026-12-17";
/** The enquiry type's priority (Laser Tender, Purchase, Tender, Budgetary, others), as in lib/tender/pending.ts. */
const TYPE_RANK = `CASE WHEN e.enquiry_category ILIKE 'laser tender' THEN 1 WHEN e.enquiry_category ILIKE 'purchase' THEN 2 WHEN e.enquiry_category ILIKE 'tender' THEN 3
  WHEN e.enquiry_category ILIKE 'b%dgetary' THEN 4 ELSE 5 END`;

export interface DocsResult { ran: boolean; drawn?: number; sheets?: number; gtpDockets?: string[]; failed?: { docket: string; step: string; reason: string }[]; left?: number }

/**
 * One batch. The dockets whose GTP is due come back in `gtpDockets` (at most `gtpPerBatch`): the route starts each in a call of its own
 * (app/api/jobs/pending-docs/gtp), because one GTP run can take minutes.
 */
export async function pendingDocsBatch(db: Db, opts: { budgetMs?: number; gtpPerBatch?: number } = {}): Promise<DocsResult> {
  const claimed = (await db.query(
    `INSERT INTO sync_state (job, last_success_at, detail) VALUES ($1, now(), '{}'::jsonb)
     ON CONFLICT (job) DO UPDATE SET last_success_at = now() WHERE sync_state.last_success_at IS NULL OR sync_state.last_success_at < now() - interval '4 minutes 30 seconds'
     RETURNING job`, [JOB])).rows.length > 0;
  if (!claimed) return { ran: false };
  const t0 = Date.now(), budget = opts.budgetMs ?? 200_000, gtpMax = opts.gtpPerBatch ?? 2;
  const out: Required<Omit<DocsResult, "ran">> = { drawn: 0, sheets: 0, gtpDockets: [], failed: [], left: 0 };

  // every docket with at least one line that has an ERP item, and what each still lacks (Puja, 25-Dec-26: "sabke banane hain" -
  // the GTP, CSD and drum drawing of every docket, quoted and closed ones too): pending dockets first, then the rest; the costing
  // sheet stays for pending dockets only
  const todo = (await db.query(
    `WITH d AS (
       SELECT e.docket_no, CASE WHEN ${PENDING_WHERE} THEN 0 ELSE 1 END AS ord0, ${TYPE_RANK} AS ord1,
              (SELECT count(*) FROM enquiry_item i WHERE i.docket_no = e.docket_no AND i.deleted_at IS NULL) AS lines,
              (SELECT count(DISTINCT x.item_id) FROM item_document x WHERE x.docket_no = e.docket_no AND x.kind = 'CSD' AND x.created_at >= $1::date) AS csd,
              (SELECT count(DISTINCT x.item_id) FROM item_document x WHERE x.docket_no = e.docket_no AND x.kind = 'DD' AND x.created_at >= $1::date) AS dd,
              EXISTS (SELECT 1 FROM gtp_docket g JOIN gtp_auto_run r ON r."recordId" = g."id" WHERE g."docketNumber" = e.docket_no
                       AND ((r."status" = 'done' AND r."createdAt" >= $2::date)
                         OR (r."status" = 'running' AND r."createdAt" > (now() AT TIME ZONE 'UTC') - interval '30 minutes')
                         OR (r."status" = 'failed' AND r."createdAt" > (now() AT TIME ZONE 'UTC') - interval '2 days'))) AS gtp_ok,
              (SELECT c.id::text FROM costing_run c WHERE c.docket_no = e.docket_no ORDER BY c.created_at DESC LIMIT 1) AS run_id,
              (SELECT c.drive_file_id FROM costing_run c WHERE c.docket_no = e.docket_no ORDER BY c.created_at DESC LIMIT 1) AS drive_id,
              e.enquiry_category, e.enquiry_date
         FROM enquiry e
        WHERE e.deleted_at IS NULL
          AND EXISTS (SELECT 1 FROM enquiry_item i WHERE i.docket_no = e.docket_no AND i.deleted_at IS NULL AND nullif(btrim(i.propose_erp_item), '') IS NOT NULL))
     SELECT docket_no, ord0 = 0 AS pending, lines::int, csd::int, dd::int, gtp_ok, run_id, drive_id FROM d
      WHERE csd < lines OR dd < lines OR NOT gtp_ok OR (ord0 = 0 AND run_id IS NOT NULL AND (drive_id IS NULL OR drive_id NOT LIKE '%#v%'))
      ORDER BY ord0, ord1, enquiry_date DESC NULLS LAST, docket_no DESC`, [DRAWINGS_FROM, GTP_RULES])).rows as {
        docket_no: string; pending: boolean; lines: number; csd: number; dd: number; gtp_ok: boolean; run_id: string | null; drive_id: string | null }[];

  // costing sheets: a few per batch, and none more once Google says its per-minute quota is used (25-Dec-26)
  let i = 0, gtpWaiting = 0, sheetQuota = false;
  const SHEETS_PER_BATCH = 6;
  for (; i < todo.length && Date.now() - t0 < budget; i++) {
    const d = todo[i];
    const step = async (name: string, fn: () => Promise<unknown>) => {
      try { await fn(); } catch (e) { out.failed.push({ docket: d.docket_no, step: name, reason: e instanceof Error ? e.message.slice(0, 200) : String(e) }); }
    };
    if (d.csd < d.lines) await step("CSD", async () => { const r = await requestDocketDrawings(db, AUTO_USER, d.docket_no, "CSD", { allLines: true }); if (!r.ok) throw new Error(r.error); out.drawn++; });
    if (d.dd < d.lines) await step("drum drawing", async () => { const r = await requestDocketDrawings(db, AUTO_USER, d.docket_no, "DD", { allLines: true }); if (!r.ok) throw new Error(r.error); out.drawn++; });
    if (d.pending && d.run_id && !String(d.drive_id ?? "").includes("#v") && !sheetQuota && out.sheets < SHEETS_PER_BATCH) await step("costing sheet", async () => {
      const r = await costingDriveSheet(db, d.run_id!);
      if ("error" in r) { if (/quota/i.test(String(r.error))) sheetQuota = true; throw new Error(String(r.error)); }
      out.sheets++;
    });
    if (!d.gtp_ok) { if (out.gtpDockets.length < gtpMax) out.gtpDockets.push(d.docket_no); else gtpWaiting++; }
  }
  // left: dockets not reached, and dockets reached whose GTP waits for a later batch
  out.left = todo.length - i + gtpWaiting;
  await db.query(`UPDATE sync_state SET detail = $2::jsonb WHERE job = $1`, [JOB, JSON.stringify({ ...out, failed: out.failed.slice(0, 20), at: new Date().toISOString() })]);
  return { ran: true, ...out, failed: out.failed.slice(0, 30) };
}

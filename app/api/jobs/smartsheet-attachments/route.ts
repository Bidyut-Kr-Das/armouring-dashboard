import { db } from "@/lib/db";
import { syncSmartsheetAttachments } from "@/lib/tender/smartsheet-attachments";
import { prismaDb } from "@/lib/tender/sql";
import { jobAuthorized, probe, unauthorized } from "@/lib/tender/sync/job-auth";
import { switchedOff } from "@/lib/connectors";

// Annex every Smartsheet attachment to its docket now (it also runs in the tender daily job). POST with Authorization: Bearer
// JOB_SECRET; body {"dryRun": true} = count only. A failed run is HTTP 200 with "success": false.
export const maxDuration = 300;

export const GET = probe;

export async function POST(req: Request) {
  if (!jobAuthorized(req)) return unauthorized();
  const off = await switchedOff("smartsheet-attachments");
  if (off) return off;
  const body = await req.json().catch(() => ({}));
  try {
    const r = await syncSmartsheetAttachments(prismaDb(db), { dryRun: body?.dryRun === true });
    return Response.json({ success: r.sheets > 0, ...r });
  } catch (err) {
    console.error("[SmartsheetAttachments] Error:", err);
    return Response.json({ success: false, error: err instanceof Error ? err.message : String(err) });
  }
}

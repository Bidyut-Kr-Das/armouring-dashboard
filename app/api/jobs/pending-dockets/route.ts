import { db } from "@/lib/db";
import { todayIst } from "@/lib/tender/logistics-data";
import { processPending } from "@/lib/tender/pending";
import { prismaDb } from "@/lib/tender/sql";
import { jobAuthorized, probe, unauthorized } from "@/lib/tender/sync/job-auth";
import { switchedOff } from "@/lib/connectors";

// Pending dockets (no quotation no. = not quoted; no costing = not costed): items proposed on app dockets, base date checked,
// draft costing made, until the time budget; the next run carries on. POST with Authorization: Bearer JOB_SECRET.
export const maxDuration = 300;

export const GET = probe;

export async function POST(req: Request) {
  if (!jobAuthorized(req)) return unauthorized();
  const off = await switchedOff("pending-dockets");
  if (off) return off;
  try {
    const r = await processPending(prismaDb(db), { today: todayIst(), budgetMs: 240_000 });
    return Response.json({ success: true, ...r, failed: r.failed.slice(0, 50) });
  } catch (err) {
    console.error("[PendingDockets] Error:", err);
    return Response.json({ success: false, error: err instanceof Error ? err.message : String(err) });
  }
}

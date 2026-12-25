import { db } from "@/lib/db";
import { pendingDocsBatch } from "@/lib/tender/pending-docs";
import { prismaDb } from "@/lib/tender/sql";
import { jobAuthorized, unauthorized } from "@/lib/tender/sync/job-auth";
import { switchedOff } from "@/lib/connectors";
import { chainNext } from "@/lib/tender/job-chain";

// GET /api/jobs/pending-docs: one batch of the pending dockets' documents (Puja, 25-Dec-26): CSD, drum drawing and the AI costing sheet
// of every line, and the AI GTP of a few dockets, each in a call of its own. Called by Vercel Cron (vercel.json) every 5 minutes; a batch that leaves work starts the next one itself.
// Needs JOB_SECRET or CRON_SECRET: it starts paid AI runs. It returns only counts; at most one batch runs per 4.5 minutes, so an extra call does nothing.
export const maxDuration = 300;
const SITE = (process.env.FREIGHT_APP_URL || "https://armouring-dashboard-v1.vercel.app").replace(/\/$/, "");

export async function GET(req: Request) {
  if (!jobAuthorized(req)) return unauthorized();
  // ?status: the last batch of both document jobs (counts only), to see their progress without running one
  if (new URL(req.url).searchParams.has("status"))
    return Response.json((await prismaDb(db).query(`SELECT job, last_success_at, detail FROM sync_state WHERE job IN ('pending-docs', 'item-masters')`)).rows);
  const off = await switchedOff("pending-docs");
  if (off) return off;
  const t0 = Date.now();
  try {
    const r = await pendingDocsBatch(prismaDb(db, 290_000), { budgetMs: 200_000, gtpPerBatch: 4 });
    // each GTP in its own function call (its own 300 s); the call only has to reach the server, its answer is not awaited
    for (const docket of r.gtpDockets ?? [])
      await Promise.race([
        fetch(`${SITE}/api/jobs/pending-docs/gtp`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${process.env.JOB_SECRET ?? ""}` }, body: JSON.stringify({ docket }) }).catch(() => null),
        new Promise((res) => setTimeout(res, 3_000)),
      ]);
    // the next batch while work is left: at once while drawings or costing sheets are made; when only GTPs are left, after 150 s, so
    // the AI GTP runs start about four every two and a half minutes and not all together
    if (r.ran && (r.left ?? 0) > 0) {
      if ((r.drawn ?? 0) > 0 || (r.sheets ?? 0) > 0) await chainNext(prismaDb(db), "pending-docs", "/api/jobs/pending-docs");
      else if (r.gtpDockets?.length) {
        // waited here, not after the answer: a call started after the answer did not reach the server
        await new Promise((res) => setTimeout(res, Math.max(0, Math.min(150_000, 280_000 - (Date.now() - t0)))));
        await chainNext(prismaDb(db), "pending-docs", "/api/jobs/pending-docs");
      }
    }
    return Response.json(r);
  } catch (err) {
    console.error("[PendingDocs] job:", err);
    return Response.json({ ran: false, error: `batch failed: ${err instanceof Error ? err.message.slice(0, 200) : "unknown"}` }, { status: 500 });
  }
}

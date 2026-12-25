import { db } from "@/lib/db";
import { runAuto } from "@/lib/gtp/desk";
import { itemMastersBatch } from "@/lib/tender/item-masters";
import { prismaDb } from "@/lib/tender/sql";
import { jobAuthorized, unauthorized } from "@/lib/tender/sync/job-auth";
import { switchedOff } from "@/lib/connectors";
import { chainNext } from "@/lib/tender/job-chain";

// GET /api/jobs/item-masters: one batch of the item documents master and the drum drawing master (Puja, 25-Dec-26): every active ERP
// cable / conductor gets its standard CSD, drum drawing and GTP (no tender: IS, Laser practice, ERP; no AI is paid for). Called by
// Vercel Cron (vercel.json) every 5 minutes; a batch that makes something starts the next one itself. Needs JOB_SECRET or
// CRON_SECRET; returns only counts.
export const maxDuration = 300;

export async function GET(req: Request) {
  if (!jobAuthorized(req)) return unauthorized();
  const off = await switchedOff("item-masters");
  if (off) return off;
  try {
    const t0 = Date.now();
    const r = await itemMastersBatch(prismaDb(db, 290_000), { budgetMs: 120_000, gtpPerBatch: 40 });
    const jobs = r.gtpJobs ?? [];
    // the standard GTPs read no tender file, so they are quick: run here, one after another, while time is left (a run not reached is
    // picked up again after 30 minutes); then the next batch while this one made something. All before the answer: a call started
    // after the answer did not reach the server.
    const { buildDraft } = await import("@/lib/gtp/auto/run");
    let ran = 0;
    for (const job of jobs) { if (Date.now() - t0 > 230_000) break; await runAuto(prismaDb(db, 60_000), job, buildDraft as never); ran++; }
    if (r.ran && (r.left ?? 0) > 0 && (r.csd ?? 0) + (r.dd ?? 0) + ran > 0) await chainNext(prismaDb(db), "item-masters", "/api/jobs/item-masters");
    return Response.json({ ...r, gtpJobs: jobs.length, gtpRun: ran });
  } catch (err) {
    console.error("[ItemMasters] job:", err);
    return Response.json({ ran: false, error: `batch failed: ${err instanceof Error ? err.message.slice(0, 200) : "unknown"}` }, { status: 500 });
  }
}

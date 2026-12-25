import { after } from "next/server";
import { db } from "@/lib/db";
import { runAuto } from "@/lib/gtp/desk";
import { itemMastersBatch } from "@/lib/tender/item-masters";
import { prismaDb } from "@/lib/tender/sql";
import { switchedOff } from "@/lib/connectors";
import { chainNext } from "@/lib/tender/job-chain";

// GET /api/jobs/item-masters: one batch of the item documents master and the drum drawing master (Puja, 25-Dec-26): every active ERP
// cable / conductor gets its standard CSD, drum drawing and GTP (no tender: IS, Laser practice, ERP; no AI is paid for). Called by
// Vercel Cron (vercel.json) twice an hour; a batch that makes something starts the next one itself. Takes no input, returns only counts.
export const maxDuration = 300;

export async function GET() {
  const off = await switchedOff("item-masters");
  if (off) return off;
  try {
    const r = await itemMastersBatch(prismaDb(db, 290_000), { budgetMs: 150_000, gtpPerBatch: 8 });
    const jobs = r.gtpJobs ?? [];
    // the standard GTPs read no tender file, so they are quick: run after the answer, one after another; then the next batch while
    // items are left (it does not wait for the schedule)
    // carry on only while a batch makes something, so items that cannot be made do not keep it going
    const more = r.ran && (r.left ?? 0) > 0 && (r.csd ?? 0) + (r.dd ?? 0) + jobs.length > 0;
    if (jobs.length || more)
      after(async () => {
        const { buildDraft } = await import("@/lib/gtp/auto/run");
        // drawings still to make: the next batch first, so a long GTP run here cannot stop the chain; only GTPs left: this batch's
        // GTPs first, then the next batch, so GTP runs do not pile up
        if (more && (r.csd ?? 0) + (r.dd ?? 0) > 0) await chainNext(prismaDb(db), "item-masters", "/api/jobs/item-masters");
        for (const job of jobs) await runAuto(prismaDb(db, 120_000), job, buildDraft as never);
        if (more && (r.csd ?? 0) + (r.dd ?? 0) === 0) await chainNext(prismaDb(db), "item-masters", "/api/jobs/item-masters");
      });
    return Response.json({ ...r, gtpJobs: jobs.length });
  } catch (err) {
    console.error("[ItemMasters] job:", err);
    return Response.json({ ran: false, error: `batch failed: ${err instanceof Error ? err.message.slice(0, 200) : "unknown"}` }, { status: 500 });
  }
}

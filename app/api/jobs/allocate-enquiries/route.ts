import { jobAuthorized, unauthorized } from "@/lib/tender/sync/job-auth";
import { connection } from "next/server";
import { changedOutside } from "@/lib/cached";
import { db } from "@/lib/db";
import { allocateTenders } from "@/lib/tender/allocation";
import { prismaDb } from "@/lib/tender/sql";
import { syncSmartsheet } from "@/lib/tender/sync/smartsheet";
import { switchedOff } from "@/lib/connectors";

// GET /api/jobs/allocate-enquiries: the allocation rule (lib/tender/allocation.ts; Puja, 17-Dec-26), called by Vercel Cron every 5 minutes
// (vercel.json), so an enquiry is allocated as it comes: the Smartsheet rows changed since the last read are taken in first (at most once in 3 minutes). Like /api/jobs/auto-cost it takes no input and returns only counts; a second call finds nothing left to change.
export const maxDuration = 300;
const JOB = "allocation:smartsheet-pull";

/** New and changed Smartsheet rows; the allocation goes on with what is here when Smartsheet does not answer. */
async function pull() {
  const sql = prismaDb(db, 90_000);
  try {
    const claimed = (await sql.query(`INSERT INTO sync_state (job, last_success_at) VALUES ($1, now()) ON CONFLICT (job) DO UPDATE SET last_success_at = now()
      WHERE sync_state.last_success_at IS NULL OR sync_state.last_success_at < now() - interval '3 minutes' RETURNING job`, [JOB])).rows;
    if (!claimed.length) return "read moments ago";
    const r = await syncSmartsheet(sql, { changed: true });
    if (!r.tender) return "Smartsheet did not answer";
    if (r.tender.inserted + r.tender.updated) changedOutside();
    return { new: r.tender.inserted, changed: r.tender.updated };
  } catch (e) {
    console.error("[Allocation] reading Smartsheet", e);
    return "Smartsheet could not be read";
  }
}

export async function GET(req: Request) {
  if (!jobAuthorized(req)) return unauthorized();
  const off = await switchedOff("allocate-enquiries");
  if (off) return off;
  await connection(); // never at build time
  try {
    const enquiries = await pull();
    const plan = await allocateTenders(db, "allocation rule");
    if (plan.totalUpdated) changedOutside();
    const reasons: Record<string, number> = {}, people: Record<string, number> = {};
    for (const r of plan.rows) {
      reasons[r.reason] = (reasons[r.reason] ?? 0) + 1;
      people[r.after.allocatedTo] = (people[r.after.allocatedTo] ?? 0) + 1;
    }
    return Response.json({ enquiries, changed: plan.totalUpdated, reasons, people });
  } catch (err) {
    console.error("[Allocation]", err);
    return Response.json({ changed: 0, error: "allocation failed" }, { status: 500 });
  }
}

import { db } from "@/lib/db";
import { compareCostings } from "@/lib/tender/costing-compare";
import { todayIst } from "@/lib/tender/logistics-data";
import { prismaDb } from "@/lib/tender/sql";
import { jobAuthorized, probe, unauthorized } from "@/lib/tender/sync/job-auth";
import { switchedOff } from "@/lib/connectors";

// AI costing vs the costing team's sheet ("Cost" upload) for every docket with both (Puja, 15-Dec-26; all dockets 25-Dec-26). POST with Authorization: Bearer JOB_SECRET.
export const maxDuration = 300;

// Vercel Cron (vercel.json, every 10 minutes) calls GET: it runs one batch of 60, never-compared dockets first, so batch after
// batch walks every docket with both costings (25-Dec-26). Any other GET is the scheduler's credential probe.
export async function GET(req: Request) {
  if (!jobAuthorized(req)) return unauthorized(); // first: anyone can write "vercel-cron" as the user agent
  if (!(req.headers.get("user-agent") ?? "").includes("vercel-cron")) return probe(req);
  const off = await switchedOff("costing-compare");
  if (off) return off;
  try {
    const r = await compareCostings(prismaDb(db, 280_000), { today: todayIst(), days: 30, limit: 60, untilMs: Date.now() + 240_000 });
    return Response.json({ success: true, compared: r.compared, skipped: r.skipped, errors: r.errors.length });
  } catch (err) {
    console.error("[CostingCompare] cron:", err);
    return Response.json({ success: false, error: err instanceof Error ? err.message : String(err) });
  }
}

export async function POST(req: Request) {
  if (!jobAuthorized(req)) return unauthorized();
  const off = await switchedOff("costing-compare");
  if (off) return off;
  try {
    const r = await compareCostings(prismaDb(db, 280_000), { today: todayIst(), days: 30, limit: 200 });
    return Response.json({ success: true, ...r, errors: r.errors.slice(0, 50) });
  } catch (err) {
    console.error("[CostingCompare] Error:", err);
    return Response.json({ success: false, error: err instanceof Error ? err.message : String(err) });
  }
}

import { db } from "@/lib/db";
import { compareCostings } from "@/lib/tender/costing-compare";
import { todayIst } from "@/lib/tender/logistics-data";
import { prismaDb } from "@/lib/tender/sql";
import { jobAuthorized, probe, unauthorized } from "@/lib/tender/sync/job-auth";
import { switchedOff } from "@/lib/connectors";

// AI costing vs the costing team's sheet ("Cost" upload) for the last month's dockets (Puja, 15-Dec-26). POST with Authorization: Bearer JOB_SECRET.
export const maxDuration = 300;

export const GET = probe;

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

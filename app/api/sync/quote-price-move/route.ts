import { db } from "@/lib/db";
import { changedOutside } from "@/lib/cached";
import { priceMoveStep } from "@/lib/tender/price-move-enquiries";
import { istDate } from "@/lib/tender/sync/daily";
import { jobAuthorized, probe, unauthorized } from "@/lib/tender/sync/job-auth";
import { switchedOff } from "@/lib/connectors";

// /api/sync/quote-price-move = laser-tender app/api/scheduler/quote-price-move: aluminium price from DAILY RM RATES, close quotations
// with an ERP contract, run the price-move rules on covered Firm quotations (the enquiries enter by themselves: lib/tender/price-move-enquiries.ts). POST with Authorization: Bearer JOB_SECRET.
export const maxDuration = 300;

export const GET = probe;

export async function POST(req: Request) {
  if (!jobAuthorized(req)) return unauthorized();
  const off = await switchedOff("quote-price-move");
  if (off) return off;
  try {
    const { run, sync } = await priceMoveStep(db, istDate(), 0);
    changedOutside();
    return Response.json({ success: !run?.errors.length, ...run, enquiries: sync });
  } catch (err) {
    console.error("[PriceMove] Error:", err);
    return Response.json({ success: false, error: err instanceof Error ? err.message : String(err) });
  }
}

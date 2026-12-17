import { changedOutside } from "@/lib/cached";
import { db } from "@/lib/db";
import { awardStep } from "@/lib/marketing/awards";
import { istToday } from "@/lib/marketing/rules";
import { followupClient } from "@/lib/tender/followup";
import { prismaDb } from "@/lib/tender/sql";

// GET /api/jobs/market-awards: the daily search for new awards (user, 17-Dec-26), called by Vercel Cron (vercel.json). Like
// /api/jobs/auto-cost it takes no input and returns only counts; it runs at most once in 20 hours, so an extra call does nothing.
export const maxDuration = 300;

export async function GET() {
  try {
    const r = await awardStep(prismaDb(db), followupClient, istToday());
    if (r.ran) changedOutside();
    return Response.json(r);
  } catch (err) {
    console.error("[MarketAwards]", err);
    return Response.json({ ran: false, error: "search failed" }, { status: 500 });
  }
}

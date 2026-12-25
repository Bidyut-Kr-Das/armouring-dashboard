import { jobAuthorized, unauthorized } from "@/lib/tender/sync/job-auth";
import { connection } from "next/server";
import { changedOutside } from "@/lib/cached";
import { db } from "@/lib/db";
import { awardStep } from "@/lib/marketing/awards";
import { istToday } from "@/lib/marketing/rules";
import { anthropicClient } from "@/lib/tender/mail-extract";
import { prismaDb } from "@/lib/tender/sql";
import { switchedOff } from "@/lib/connectors";

// GET /api/jobs/market-awards: the daily search for new awards (user, 17-Dec-26), called by Vercel Cron (vercel.json). Like
// /api/jobs/auto-cost it takes no input and returns only counts; it runs at most once in 19 hours, so an extra call does nothing.
export const maxDuration = 300;

export async function GET(req: Request) {
  if (!jobAuthorized(req)) return unauthorized();
  const off = await switchedOff("market-awards");
  if (off) return off;
  await connection(); // never at build time
  try {
    const r = await awardStep(prismaDb(db), anthropicClient(), istToday());
    if (r.ran) changedOutside();
    return Response.json(r);
  } catch (err) {
    console.error("[MarketAwards]", err);
    return Response.json({ ran: false, error: "search failed" }, { status: 500 });
  }
}

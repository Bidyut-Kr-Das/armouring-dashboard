import { jobAuthorized, unauthorized } from "@/lib/tender/sync/job-auth";
import { connection } from "next/server";
import { changedOutside } from "@/lib/cached";
import { db } from "@/lib/db";
import { winnersStep } from "@/lib/marketing/tender-winners";
import { istToday } from "@/lib/marketing/rules";
import { anthropicClient } from "@/lib/tender/mail-extract";
import { prismaDb } from "@/lib/tender/sql";
import { switchedOff } from "@/lib/connectors";

// GET /api/jobs/tender-winners: who won the tenders we quoted for (user, 17-Dec-26), called every hour by Vercel Cron. Like
// /api/jobs/auto-cost it takes no input and returns only counts; at most every 20 minutes, with a daily limit on its searches (lib/marketing/tender-winners.ts).
export const maxDuration = 300;

export async function GET(req: Request) {
  if (!jobAuthorized(req)) return unauthorized();
  const off = await switchedOff("tender-winners");
  if (off) return off;
  await connection(); // never at build time
  try {
    const r = await winnersStep(prismaDb(db, 90_000), anthropicClient(), istToday());
    if (r.ran) changedOutside();
    return Response.json(r);
  } catch (err) {
    console.error("[TenderWinners]", err);
    return Response.json({ ran: false, error: "run failed" }, { status: 500 });
  }
}

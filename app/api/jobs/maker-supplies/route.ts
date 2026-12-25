import { jobAuthorized, unauthorized } from "@/lib/tender/sync/job-auth";
import { connection } from "next/server";
import { changedOutside } from "@/lib/cached";
import { db } from "@/lib/db";
import { suppliesStep } from "@/lib/marketing/supplies";
import { istToday } from "@/lib/marketing/rules";
import { anthropicClient } from "@/lib/tender/mail-extract";
import { prismaDb } from "@/lib/tender/sql";
import { switchedOff } from "@/lib/connectors";

// GET /api/jobs/maker-supplies: reads other makers' public websites for whom they supplied (user, 17-Dec-26), called every 15 minutes by Vercel Cron. Like
// /api/jobs/auto-cost it takes no input and returns only counts; one run at a time and a daily limit (lib/marketing/supplies.ts).
export const maxDuration = 300;

export async function GET(req: Request) {
  if (!jobAuthorized(req)) return unauthorized();
  const off = await switchedOff("maker-supplies");
  if (off) return off;
  await connection(); // never at build time
  try {
    const r = await suppliesStep(prismaDb(db), anthropicClient(), istToday());
    if (r.ran) changedOutside();
    return Response.json(r);
  } catch (err) {
    console.error("[MakerSupplies]", err);
    return Response.json({ ran: false, error: "reading failed" }, { status: 500 });
  }
}

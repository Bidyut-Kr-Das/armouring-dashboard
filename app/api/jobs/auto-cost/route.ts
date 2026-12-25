import { jobAuthorized, unauthorized } from "@/lib/tender/sync/job-auth";
import { db } from "@/lib/db";
import { autoCostBatch } from "@/lib/tender/auto-cost";
import { todayIst } from "@/lib/tender/logistics-data";
import { changedOutside } from "@/lib/cached";
import { priceMoveStep } from "@/lib/tender/price-move-enquiries";
import { prismaDb } from "@/lib/tender/sql";
import { switchedOff } from "@/lib/connectors";

// GET /api/jobs/auto-cost: one automatic AI-costing batch (pending, then quoted dockets), whether or not anyone opens the app
// (Puja, 16-Dec-26). Called every 15 minutes by the repository's scheduled workflow (.github/workflows/auto-cost.yml) and daily by
// Vercel Cron. It takes no input and returns only counts; at most one batch runs per 10 minutes, so an extra call does nothing.
export const maxDuration = 300;

export async function GET(req: Request) {
  if (!jobAuthorized(req)) return unauthorized();
  const off = await switchedOff("auto-cost");
  if (off) return off;
  const t0 = Date.now();
  // the MD's price-move rule on the enquiries, at most once an hour (user, 17-Dec-26): drafts for approval, mails only if auto-send is on
  const priceMove = await priceMoveStep(db, todayIst()).catch((e) => { console.error("[PriceMove] step:", e); return null; });
  if (priceMove?.ran) changedOutside();
  try {
    return Response.json(await autoCostBatch(prismaDb(db, 290_000), todayIst(), 240_000 - (Date.now() - t0)));
  } catch (err) {
    console.error("[AutoCost] job:", err);
    return Response.json({ ran: false, error: "batch failed" }, { status: 500 });
  }
}

import { db } from "@/lib/db";
import { autoCostBatch } from "@/lib/tender/auto-cost";
import { todayIst } from "@/lib/tender/logistics-data";
import { prismaDb } from "@/lib/tender/sql";

// GET /api/jobs/auto-cost: one automatic AI-costing batch (pending, then quoted dockets), whether or not anyone opens the app
// (Puja, 16-Dec-26). Called every 15 minutes by the repository's scheduled workflow (.github/workflows/auto-cost.yml) and daily by
// Vercel Cron. It takes no input and returns only counts; at most one batch runs per 10 minutes, so an extra call does nothing.
export const maxDuration = 300;

export async function GET() {
  try {
    return Response.json(await autoCostBatch(prismaDb(db, 290_000), todayIst(), 240_000));
  } catch (err) {
    console.error("[AutoCost] job:", err);
    return Response.json({ ran: false, error: "batch failed" }, { status: 500 });
  }
}

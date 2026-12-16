import { connection } from "next/server";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { prismaDb } from "@/lib/tender/costing/prisma-db";
import { processPending, SPEC_COSTING_FROM } from "@/lib/tender/pending";
import { mayWriteEnquiry } from "../../../enquiry/_access";

export const maxDuration = 300;

/**
 * POST /api/enquiry/cost-run {scope: "pending" | "quoted"}: one batch of AI costings (about 4 minutes), pending dockets or quoted
 * ones (Puja, 16-Dec-26: "even if the costing was already done, cost against the respective dockets"), priority order, newest
 * first; runs made before the spec-based costing are made again. Call again while "more" is true.
 */
export async function POST(req: Request) {
  await connection();
  const user = (await auth())?.user;
  if (!user || !mayWriteEnquiry(user)) return Response.json({ error: "Needs an enquiry or costing role" }, { status: 403 });
  const body = (await req.json().catch(() => ({}))) as { scope?: string };
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  const r = await processPending(prismaDb(db, 290_000), { today, budgetMs: 240_000, actor: user.email ?? "cost-run", quoted: body.scope === "quoted", redoBefore: SPEC_COSTING_FROM });
  const reasons = [...new Set(r.failed.map((f) => f.reason))].slice(0, 5);
  return Response.json({ scope: body.scope === "quoted" ? "quoted" : "pending", costed: r.costed, notCosted: r.failed.length, reasons, more: r.stoppedAtBudget });
}

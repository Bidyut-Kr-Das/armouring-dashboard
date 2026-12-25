import { db } from "@/lib/db";
import { pendingDocsBatch } from "@/lib/tender/pending-docs";
import { prismaDb } from "@/lib/tender/sql";
import { switchedOff } from "@/lib/connectors";

// GET /api/jobs/pending-docs: one batch of the pending dockets' documents (Puja, 25-Dec-26): CSD, drum drawing and the AI costing sheet
// of every line, and the AI GTP of a few dockets, each in a call of its own. Called every 10 minutes by .github/workflows/pending-docs.yml.
// It takes no input and returns only counts; at most one batch runs per 8 minutes, so an extra call does nothing.
export const maxDuration = 300;
const SITE = (process.env.FREIGHT_APP_URL || "https://armouring-dashboard-v1.vercel.app").replace(/\/$/, "");

export async function GET() {
  const off = await switchedOff("pending-docs");
  if (off) return off;
  try {
    const r = await pendingDocsBatch(prismaDb(db, 290_000), { budgetMs: 220_000, gtpPerBatch: 4 });
    // each GTP in its own function call (its own 300 s); the call only has to reach the server, its answer is not awaited
    for (const docket of r.gtpDockets ?? [])
      await Promise.race([
        fetch(`${SITE}/api/jobs/pending-docs/gtp`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${process.env.JOB_SECRET ?? ""}` }, body: JSON.stringify({ docket }) }).catch(() => null),
        new Promise((res) => setTimeout(res, 3_000)),
      ]);
    return Response.json(r);
  } catch (err) {
    console.error("[PendingDocs] job:", err);
    return Response.json({ ran: false, error: "batch failed" }, { status: 500 });
  }
}

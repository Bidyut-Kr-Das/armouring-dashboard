import { db } from "@/lib/db";
import { runAuto } from "@/lib/gtp/desk";
import { requestDocketGtp } from "@/lib/tender/item-docs";
import { AUTO_USER } from "@/lib/tender/pending-docs";
import { prismaDb } from "@/lib/tender/sql";
import { jobAuthorized, probe, unauthorized } from "@/lib/tender/sync/job-auth";

// POST /api/jobs/pending-docs/gtp { docket } (Bearer JOB_SECRET): the AI GTP of every line of one pending docket, run to the end in
// this call. Started by the pending-docs batch only.
export const maxDuration = 300;
export const GET = probe;

export async function POST(req: Request) {
  if (!jobAuthorized(req)) return unauthorized();
  const { docket } = (await req.json().catch(() => ({}))) as { docket?: string };
  const r = await requestDocketGtp(prismaDb(db), AUTO_USER, docket, { allLines: true });
  if (!r.ok) return Response.json({ ok: false, error: r.error }, { status: r.status });
  const { buildDraft } = await import("@/lib/gtp/auto/run");
  await runAuto(prismaDb(db, 290_000), r.job, buildDraft as never);
  return Response.json({ ok: true, note: r.note });
}

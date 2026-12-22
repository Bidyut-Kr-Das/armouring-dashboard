import { db } from "@/lib/db";
import { hasParsedCosting } from "@/lib/tender/costing-parsed";
import { jobAuthorized, probe, unauthorized } from "@/lib/tender/sync/job-auth";
import { publishCostingParseTask } from "@/lib/tenderexec/queue/publisher";

export const maxDuration = 300;

// laser-tender's "Push All to Queue" (actions/tenders.ts pushCostingToQueue, scripts/pushCostingToQueue.mjs; user 21-Dec-26):
// each docket with a costing attachment link and no parsed costing yet goes to the automation-v2 parsing queue; the worker
// calls back POST /api/costing/parsed. Run it after the costing link refresh (POST /api/jobs/tender-costing).
// POST, Authorization: Bearer JOB_SECRET; body { "limit": 10 } = only the first 10, { "dryRun": true } = count, send nothing.
// Only web links (Drive / AppSheet): laser-tender's encrypted office paths ("ENC1...") are replaced by Drive links by
// POST /api/jobs/costing-files and are skipped until then.
export const GET = probe;

export async function POST(req: Request) {
  if (!jobAuthorized(req)) return unauthorized();
  // the worker calls back only for jobs that name our client id
  if (!process.env.AUTOMATION_V2_CLIENT_ID?.trim()) return Response.json({ ok: false, error: "AUTOMATION_V2_CLIENT_ID is not set" }, { status: 503 });
  const body = (await req.json().catch(() => ({}))) as { limit?: unknown; dryRun?: unknown };
  const limit = body.limit === undefined ? null : Number(body.limit);
  if (limit !== null && (!Number.isInteger(limit) || limit < 1)) return Response.json({ ok: false, error: "limit must be a positive whole number" }, { status: 400 });

  const rows = await db.smartsheetTender.findMany({
    where: { attachmentUrl: { startsWith: "http" }, docketNumber: { not: null } },
    select: { docketNumber: true, attachmentUrl: true, cvaValue: true, proposedQty: true },
    orderBy: { createdAt: "desc" },
  });
  const due = rows.filter((r) => !hasParsedCosting(r) && r.docketNumber?.trim());
  const send = limit === null ? due : due.slice(0, limit);
  if (body.dryRun === true) return Response.json({ ok: true, dryRun: true, withLink: rows.length, due: due.length, wouldSend: send.length });

  let published = 0;
  const failed: string[] = [];
  // one after another: parallel publishes race the RabbitMQ connect
  for (const r of send) {
    const sent = await publishCostingParseTask({ referenceNo: r.docketNumber!.trim(), file_link: r.attachmentUrl!.trim() }).catch((e) => {
      console.error("[CostingParse]", r.docketNumber, e);
      return false;
    });
    if (sent) published++;
    else failed.push(r.docketNumber!);
  }
  const status = send.length && !published ? 503 : 200;
  return Response.json({ ok: status === 200, withLink: rows.length, due: due.length, published, failed }, { status });
}

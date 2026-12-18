import { db } from "@/lib/db";
import { prismaDb } from "@/lib/tender/sql";
import { runCostingRefresh } from "@/lib/tender/sync/costing";
import { jobAuthorized, probe, unauthorized } from "@/lib/tender/sync/job-auth";
import { switchedOff } from "@/lib/connectors";

// The costing sheet refresh (laser-tender app/api/costing/refresh, step 1 of its nightly costing job): the costing attachment
// link of each docket, from Google Sheets. POST with Authorization: Bearer JOB_SECRET; body {"dryRun": true} = read the sheets
// and write nothing. A failed run is HTTP 200 with "success": false, as the tender daily job. Also: npm run sync:tender -- costing.
export const maxDuration = 300;

export const GET = probe;

export async function POST(req: Request) {
  if (!jobAuthorized(req)) return unauthorized();
  const off = await switchedOff("tender-costing");
  if (off) return off;
  const body = await req.json().catch(() => ({}));
  return Response.json(await runCostingRefresh(prismaDb(db), { dryRun: body?.dryRun === true }));
}

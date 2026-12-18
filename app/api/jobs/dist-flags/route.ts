import { db } from "@/lib/db";
import { rulesInForce, ruleState, runFlags } from "@/lib/dist/rules";
import { jobAuthorized, unauthorized } from "@/lib/tender/sync/job-auth";
import { switchedOff } from "@/lib/connectors";

// Distribution Projects rule check (guide phase P2; MD mail 14-Dec-26), for the outside scheduler with
// Authorization: Bearer JOB_SECRET – after each data load, or daily:
//   GET  /api/jobs/dist-flags   each rule and whether it is running – changes nothing.
//   POST /api/jobs/dist-flags   checks the running rules and brings the flags in line (raises, updates, closes). Sends nothing.
export const maxDuration = 120;

export async function GET(req: Request) {
  if (!jobAuthorized(req)) return unauthorized();
  return Response.json({ ok: true, rules: (await rulesInForce(db)).map((r) => ({ code: r.code, status: r.status, state: ruleState(r) })) });
}

export async function POST(req: Request) {
  if (!jobAuthorized(req)) return unauthorized();
  const off = await switchedOff("dist-flags");
  if (off) return off;
  return Response.json({ ok: true, ...(await runFlags(db)) });
}

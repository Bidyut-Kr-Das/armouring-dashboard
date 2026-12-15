import { jobAuthorized, unauthorized } from "@/lib/tender/sync/job-auth";
import { db } from "@/lib/db";
import { changedOutside } from "@/lib/cached";
import { syncAll } from "@/lib/dhulagori/sync";

export const maxDuration = 300;

/** Scheduled pull from the data server. Caller sends "Authorization: Bearer <JOB_SECRET>". */
export async function POST(req: Request) {
  if (!jobAuthorized(req)) return unauthorized();
  const result = await syncAll(db).finally(changedOutside);
  return Response.json(result, { status: result.every((r) => r.ok) ? 200 : 502 });
}

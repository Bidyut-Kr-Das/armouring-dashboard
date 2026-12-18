import { jobAuthorized, probe, unauthorized } from "@/lib/tender/sync/job-auth";
import { changedOutside } from "@/lib/cached";
import { db } from "@/lib/db";
import { syncMcMails } from "@/lib/mail/mc-sync";
import { syncOrderMails } from "@/lib/mail/sync";
import { switchedOff } from "@/lib/connectors";

// Scheduled read of the order mailbox (phase 1b: order copies; also MC request / approval / MC-no. mails), e.g. every 30 minutes from n8n. Kharagpur only: the mailbox is
// Kharagpur's and Dhulagori has no orders from a sync. Read-only towards Gmail.
export const maxDuration = 300;

/** Credential probe for the scheduler: checks the secret, runs nothing. */
export const GET = probe;

export async function POST(req: Request) {
  if (!jobAuthorized(req)) return unauthorized();
  const off = await switchedOff("order-mail");
  if (off) return off;
  try {
    const r = await syncOrderMails(db);
    // MC request / approval / MC-no. mails from the same mailbox (no AI).
    const mc = await syncMcMails(db).catch((e: Error) => ({ listed: 0, read: 0, mcMails: 0, failed: 1, problem: e.message }));
    changedOutside();
    return Response.json({ ok: !r.problem && !mc.problem, ...r, mcMails: mc }, { status: (r.problem && !r.read) || (mc.problem && !mc.read) ? 502 : 200 });
  } catch (e) {
    return Response.json({ ok: false, error: (e as Error).message }, { status: 500 });
  }
}

import { changedOutside } from "@/lib/cached";
import { db } from "@/lib/db";
import { istToday } from "@/lib/marketing/rules";
import { syncTenders } from "@/lib/marketing/write";
import { prismaDb } from "@/lib/tender/sql";
import { jobAuthorized, probe, unauthorized } from "@/lib/tender/sync/job-auth";
import { switchedOff } from "@/lib/connectors";

// Developer Guide §7 (MD mail 14-Dec-26): the office-LAN job pushes new and changed tenders of the Tender dashboard
// here, since Vercel cannot reach 192.168.x.x. POST { "tenders": [ { source, source_id, …§3.1 fields, extraction } ] }
// with Authorization: Bearer JOB_SECRET (the service token of the other jobs). Idempotent on source + source_id.
// shortcut: the pushing job is not written; the Tender dashboard gives its live list only behind its own sign-in
// (lib/flow/sources/tender-dashboard.ts). Write it once the AI team gives a read-only export (guide §14.2).
export const maxDuration = 300;

export const GET = probe;

export async function POST(req: Request) {
  if (!jobAuthorized(req)) return unauthorized();
  const off = await switchedOff("marketing-tenders");
  if (off) return off;
  const body = await req.json().catch(() => null);
  try {
    const out = await syncTenders(prismaDb(db, 240_000), body?.tenders, istToday());
    changedOutside();
    return Response.json({ ok: true, ...out });
  } catch (err) {
    console.error("[MarketingSync] Error:", err);
    return Response.json({ ok: false, error: err instanceof Error ? err.message : String(err) }, { status: (err as { code?: string })?.code ? 500 : 400 });
  }
}

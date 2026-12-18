import { jobAuthorized, probe, unauthorized } from "@/lib/tender/sync/job-auth";
import { db } from "@/lib/db";
import { syncMasterSheets } from "@/lib/master/sync";
import { switchedOff } from "@/lib/connectors";

// Scheduled copy of the master tables (CONT EX 2 tabs of the Power BI Master Data sheet, lib/master/tabs.ts), called on
// an interval by the outside scheduler (e.g. n8n): POST with Authorization: Bearer JOB_SECRET. Read-only towards the sheet.
export const maxDuration = 300;

/** Credential probe for the scheduler: checks the secret, runs nothing. */
export const GET = probe;

export async function POST(req: Request) {
  if (!jobAuthorized(req)) return unauthorized();
  const off = await switchedOff("master-sheets");
  if (off) return off;
  try {
    const tabs = await syncMasterSheets(db);
    return Response.json({ ok: tabs.every((t) => t.ok), tabs }, { status: tabs.every((t) => t.ok) ? 200 : 207 });
  } catch (e) {
    // The sheet could not be read at all: every tab keeps its last good copy.
    console.error("[master-sheets]", e);
    return Response.json({ ok: false, error: "Could not read the master sheet" }, { status: 502 });
  }
}

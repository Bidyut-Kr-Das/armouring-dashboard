import { jobAuthorized, probe, unauthorized } from "@/lib/tender/sync/job-auth";
import { db } from "@/lib/db";
import { changedOutside } from "@/lib/cached";
import { syncSources } from "@/lib/cards/load";
import { runClub } from "@/lib/club/run";
import { offConnectors, switchedOff } from "@/lib/connectors";

// Scheduled sync (documentation.md §8): syncs the source sheets and SFG into the database. Data only: card versions are
// made only on request (cards page button or the MCP tool generate_cards), so the scheduler can call this as often as it likes.
export const maxDuration = 300;

/** Credential probe for the scheduler: checks the secret, runs nothing. */
export const GET = probe;

export async function POST(req: Request) {
  if (!jobAuthorized(req)) return unauthorized();
  const off = await switchedOff("cards");
  if (off) return off;
  try {
    const r = await syncSources(db).finally(changedOutside);
    // Club & Run connector (user, 18-Dec-26): the new orders are lotted at once; only proposals, the MD approves. Its failure never fails the sync.
    const club = (await offConnectors()).includes("club-run") ? "switched off" : await runClub(db, "scheduler").then((x) => `${x.lots} lots proposed`, (e: Error) => `failed: ${e.message}`);
    // Old SFG data is stored and reported, not failed on: it only stops a card version until SFG is fresh again.
    return Response.json({ ok: true, results: [{ source: "sources", status: "synced", pulledAt: r.pulledAt, warning: r.problem, error: null }], club });
  } catch (e) {
    // Sheets not readable, SFG not readable: non-2xx so the scheduler retries and alerts.
    return Response.json({ ok: false, results: [{ source: "sources", status: "failed", error: (e as Error).message }] }, { status: 500 });
  }
}

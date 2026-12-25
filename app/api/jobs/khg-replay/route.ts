// GET /api/jobs/khg-replay – puts the website's own changes back on the copied Cable mfg unit new sheets after n8n's
// one-way refresh from the Claude-side originals (MD 18-Dec-26: what is done on the website stays on the website).
// Called by Vercel Cron (vercel.json) 5 minutes after each 15-minute refresh. Takes no input, returns only counts.
// Writes only the copies (lib/khg/live.ts KHG_SHEETS), only allow-listed tabs, only what the journal holds.
import { jobAuthorized, unauthorized } from "@/lib/tender/sync/job-auth";
import { connection } from "next/server";
import { clearLive } from "@/lib/khg/live-read";
import { replayJournal } from "@/lib/khg/replay";
import { sheetIO, writeConfigured } from "@/lib/khg/sheet-io";
import { switchedOff } from "@/lib/connectors";

export const maxDuration = 120;

export async function GET(req: Request) {
  if (!jobAuthorized(req)) return unauthorized();
  const off = await switchedOff("khg-replay");
  if (off) return off;
  await connection(); // never at build time
  if (!writeConfigured()) return Response.json({ actions: 0, reason: "not configured" });
  try {
    const r = await replayJournal(sheetIO());
    clearLive();
    return Response.json({ actions: r.actions, written: r.written, skipped: r.skipped.length, why: r.skipped.slice(0, 20) });
  } catch (e) {
    return Response.json({ actions: 0, reason: e instanceof Error ? e.message : "replay failed" }, { status: 503 });
  }
}

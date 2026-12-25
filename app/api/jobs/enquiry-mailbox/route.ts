import { jobAuthorized, unauthorized } from "@/lib/tender/sync/job-auth";
import { put } from "@vercel/blob";
import { connection } from "next/server";
import { changedOutside } from "@/lib/cached";
import { switchedOff } from "@/lib/connectors";
import { db } from "@/lib/db";
import { runMailboxIngest } from "@/lib/tender/mail-ingest";
import { prismaDb } from "@/lib/tender/sql";

// GET /api/jobs/enquiry-mailbox: Laser's own mailboxes read for enquiry threads and each linked to its docket with its files
// (lib/tender/mailbox-feed.ts; Puja, 18-Dec-26). Called by Vercel Cron every 15 minutes (vercel.json); at most one run in 10 minutes,
// so an extra call does nothing. Takes no input and returns only counts.
export const maxDuration = 300;
const LOCK = "mail:mailboxes-run";

export async function GET(req: Request) {
  if (!jobAuthorized(req)) return unauthorized();
  await connection();
  const off = await switchedOff("enquiry-mailbox");
  if (off) return off;
  const sql = prismaDb(db);
  const claimed = (await sql.query(`INSERT INTO sync_state (job, last_success_at) VALUES ($1, now()) ON CONFLICT (job) DO UPDATE SET last_success_at = now()
    WHERE sync_state.last_success_at IS NULL OR sync_state.last_success_at < now() - interval '10 minutes' RETURNING job`, [LOCK])).rows;
  if (!claimed.length) return Response.json({ ran: false, why: "ran moments ago" });
  try {
    const res = await runMailboxIngest(db, (path, bytes, contentType) => put(path, bytes, { access: "private", contentType, addRandomSuffix: false, allowOverwrite: true }));
    if (!res) return Response.json({ ran: false, why: "no mailbox set (ENQUIRY_MAILBOXES)" });
    if (res.linked) changedOutside();
    return Response.json({ ran: true, scanned: res.scanned, stored: res.stored, linked: res.linked, review: res.review, waiting: res.waiting, itemsFrom: res.dockets.length, errors: res.errors.length });
  } catch (err) {
    console.error("[EnquiryMailbox] job:", err);
    return Response.json({ ran: false, error: err instanceof Error ? err.message.slice(0, 300) : "failed" }, { status: 500 });
  }
}

import { put } from "@vercel/blob";
import { after, connection } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import { canWrite } from "@/lib/access/pages";
import { db } from "@/lib/db";
import { feedAuthorized, receiveMail, SentMail, toEntry } from "@/lib/tender/mail-feed";
import { runMailIngestFrom } from "@/lib/tender/mail-ingest";
import { prismaDb } from "@/lib/tender/sql";
import { mayWriteEnquiry } from "../../../enquiry/_access";

export const maxDuration = 300;

const s = (max: number) => z.string().max(max).default("");
const Thread = z.object({
  thread_id: z.string().min(1).max(200), kind: s(40).default("enquiry"), matched_on: z.array(z.string().max(200)).max(20).default([]),
  date: z.string().min(10).max(40), last_updated: z.string().min(10).max(40), first_from: s(300), first_from_email: s(300), latest_from: s(300),
  message_froms: z.array(z.string().max(300)).max(100).default([]), to_details: s(4000), cc_details: s(4000), subject: s(1000), company: s(300),
  msg_count: z.number().int().min(1).max(500).default(1), attach_names: s(8000), attach_links: s(16000), body: s(60000), ocr_text: s(120000).optional(),
});

/**
 * The mail app, with x-api-key (user, 16-Dec-26): one sent mail with its files (docs/enquiry-mail-feed.md). It is stored and matched, the
 * answer goes back at once, and after it a new one is read by the AI and logged as an enquiry.
 */
async function fromApp(req: Request) {
  const parsed = SentMail.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ success: false, error: "Bad request", issues: parsed.error.issues.slice(0, 5).map((i) => `${i.path.join(".") || "body"}: ${i.message}`) }, { status: 400 });
  const mail = parsed.data;
  if (!toEntry(mail)) return Response.json({ success: true, status: "skipped", reason: "not sent to laserentryone or enquiry@" });
  try {
    const r = await receiveMail(prismaDb(db), mail, (path, bytes, contentType) => put(path, bytes, { access: "private", contentType, addRandomSuffix: false, allowOverwrite: true }));
    const run = await runMailIngestFrom(db, [r.thread], { read: false });
    after(() => runMailIngestFrom(db, []).then((x) => { if (x.errors.length) console.error("[MailFeed] reading:", x.errors); }, (err) => console.error("[MailFeed] reading:", err)));
    return Response.json({
      success: true, status: !run.stored ? "updated" : run.linked ? "linked" : run.review ? "review" : "waiting", thread_id: r.thread.thread_id,
      client_mail_found: r.original, files_stored: r.stored, files_not_stored: r.notStored, files_without_text: r.noText,
    });
  } catch (err) {
    console.error("[MailFeed] Error:", err);
    // the caller holds the API key: the reason goes back, so the mail app's log shows why (Puja, 24-Dec-26), without a stack
    const why = err instanceof Error ? err.message.replace(/\s+/g, " ").slice(0, 300) : "unknown";
    return Response.json({ success: false, error: `The mail could not be stored (${why}). Send it again.` }, { status: 500 });
  }
}

/**
 * POST /api/enquiry/mail-feed {threads: [...]}: enquiry mails picked from Puja's mailbox by her triage rule, pushed by a person with an
 * enquiry or tender role (signed in). Each is linked to its docket, put up for review, or read and logged as a new enquiry with its
 * attachments linked (lib/tender/mail-ingest.ts runMailIngestFrom). At most 50 threads per call.
 */
export async function POST(req: Request) {
  await connection();
  if (req.headers.has("x-api-key")) return feedAuthorized(req) ? fromApp(req) : Response.json({ success: false, error: "Invalid API key" }, { status: 401 });
  const user = (await auth())?.user;
  if (!user) return Response.json({ error: "Sign in first" }, { status: 401 });
  if (!mayWriteEnquiry(user) || !canWrite(user, "/enquiry")) return Response.json({ error: "Needs an enquiry or tender role" }, { status: 403 });
  const parsed = z.object({ threads: z.array(Thread).min(1).max(50) }).safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Bad request", issues: parsed.error.issues.slice(0, 5) }, { status: 400 });
  try {
    return Response.json({ success: true, ...(await runMailIngestFrom(db, parsed.data.threads)) });
  } catch (err) {
    console.error("[MailFeed] Error:", err);
    return Response.json({ success: false, error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
}

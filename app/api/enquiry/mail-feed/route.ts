import { connection } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { runMailIngestFrom } from "@/lib/tender/mail-ingest";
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
 * POST /api/enquiry/mail-feed {threads: [...]}: enquiry mails picked from Puja's mailbox by her triage rule, pushed by a person with an
 * enquiry or tender role (signed in). Each is linked to its docket, put up for review, or read and logged as a new enquiry with its
 * attachments linked (lib/tender/mail-ingest.ts runMailIngestFrom). At most 50 threads per call.
 */
export async function POST(req: Request) {
  await connection();
  const user = (await auth())?.user;
  if (!user) return Response.json({ error: "Sign in first" }, { status: 401 });
  if (!mayWriteEnquiry(user)) return Response.json({ error: "Needs an enquiry or tender role" }, { status: 403 });
  const parsed = z.object({ threads: z.array(Thread).min(1).max(50) }).safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Bad request", issues: parsed.error.issues.slice(0, 5) }, { status: 400 });
  try {
    return Response.json({ success: true, ...(await runMailIngestFrom(db, parsed.data.threads)) });
  } catch (err) {
    console.error("[MailFeed] Error:", err);
    return Response.json({ success: false, error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
}

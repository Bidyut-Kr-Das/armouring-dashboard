import { createHash, timingSafeEqual } from "node:crypto";
import { db } from "@/lib/db";
import { followupMessages, sendFollowups, signFollowup, toWhatsAppNumber } from "@/lib/tender/allocation-reminder";
import { withNotifier } from "@/lib/tender/notify";
import { prismaDb } from "@/lib/tender/sql";

// Enquiry follow-up on WhatsApp (user, 15-Dec-26; replaces laser-tender app/api/scheduler/allocation-reminder), for the office
// scheduler with Authorization: Bearer JOB_SECRET. Each allocated person gets ONE enquiry with an editable field still empty, Purchase first,
// with a link to its form (/enquiry/followup/<token>). Scheduled every 20 minutes, 9 am to 7 pm: the same docket goes again until every field
// is filled on the form (saved straight to the dashboard), and only then the next one.
//   GET  /api/jobs/enquiry-followup   the messages that would go now – nothing is sent.
//   POST /api/jobs/enquiry-followup   sends them through RabbitMQ (RABBITMQ_URL) to the notification-service.
//        ?only=NAME      just that person;   ?only=NAME&to=9198...   that person's message to another number (a test).
export const maxDuration = 120;

const hash = (s: string) => createHash("sha256").update(s).digest();
function authorized(req: Request) {
  const secret = process.env.JOB_SECRET;
  const given = req.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  return !!secret && !!given && timingSafeEqual(hash(given), hash(secret));
}

async function messages(req: Request) {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET is not set: the form links cannot be signed");
  const url = new URL(req.url);
  const base = (process.env.AUTH_URL || url.origin).replace(/\/+$/, "");
  const only = url.searchParams.get("only")?.trim().toUpperCase();
  const to = url.searchParams.get("to");
  if (to && !(only && toWhatsAppNumber(to))) throw new Error("?to= needs ?only=NAME and a number with its country code");
  const all = await followupMessages(prismaDb(db), (f) => `${base}/enquiry/followup/${signFollowup(f.docket, f.name, secret)}`);
  return all.filter((m) => !only || m.name === only).map((m) => (to ? { ...m, to: toWhatsAppNumber(to) } : m));
}
const failed = (e: unknown) => Response.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 });

export async function GET(req: Request) {
  if (!authorized(req)) return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  try {
    return Response.json({ ok: true, sent: 0, preview: await messages(req) });
  } catch (e) {
    return failed(e);
  }
}

export async function POST(req: Request) {
  if (!authorized(req)) return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  try {
    const due = await messages(req);
    const run = due.some((m) => m.to) ? await withNotifier((publish) => sendFollowups(due, publish)) : await sendFollowups(due, async () => false);
    console.log(`[EnquiryFollowup] ${run.sent.length} sent, ${run.failed.length} failed, no phone: ${run.noPhone.join(", ") || "-"}`);
    // People without a phone are listed in noPhone; that alone does not fail the run (as laser-tender).
    return Response.json({ ok: run.failed.length === 0, ...run }, { status: run.failed.length ? 502 : 200 });
  } catch (e) {
    console.error("[EnquiryFollowup]", e);
    return failed(e);
  }
}

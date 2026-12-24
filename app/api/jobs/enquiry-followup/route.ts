import { changedOutside } from "@/lib/cached";
import { db } from "@/lib/db";
import { remindBookings } from "@/lib/tender/booking";
import { followupMessages, toWhatsAppNumber } from "@/lib/tender/allocation-reminder";
import { updateField } from "@/lib/tender/enquiry-edit";
import { escalateTo, followupClient, heldAsk, parseInbound, readReplies, rejudge, runFollowups, statusCallBacks } from "@/lib/tender/followup";
import { readPersonal } from "@/lib/tender/whatsapp-log";
import { readPersonalQueue, readReplyQueue, withNotifier } from "@/lib/tender/notify";
import { prismaDb } from "@/lib/tender/sql";
import { runTargetOffers } from "@/lib/tender/target-offer";
import { jobAuthorized as authorized } from "@/lib/tender/sync/job-auth";
import { switchedOff } from "@/lib/connectors";
import { syncSmartsheet } from "@/lib/tender/sync/smartsheet";

// Enquiry follow-up on WhatsApp (user, 15-Dec-26; replaces laser-tender app/api/scheduler/allocation-reminder), for the office
// scheduler with Authorization: Bearer JOB_SECRET, every 20 minutes 10 am to 7 pm. Each allocated person is asked about ONE enquiry
// whose Status is empty and which has a quotation number, Purchase before the others and the latest first (user, 22-Dec-26), and replies on WhatsApp: each run first reads the replies from Evolution's RabbitMQ queue (readReplies). The same docket goes again 20 minutes
// after the first send if no answer came; 20 minutes after that second send with no answer the manager is told once,
// and the same message goes on every 20 minutes marked "escalated to your manager" until answered (lib/tender/followup.ts).
//   GET  /api/jobs/enquiry-followup   the asks as they stand – nothing is sent or written.
//   POST /api/jobs/enquiry-followup   sends what is due through RabbitMQ (RABBITMQ_URL) to the notification-service.
//        ?only=NAME      just that person;   ?only=NAME&to=9198...   that person's message to another number (a test).
// A full run first reads what changed in Smartsheet, so an enquiry quoted minutes ago is the one asked (user, 17-Dec-26).
export const maxDuration = 300;
const PULL_MS = 90_000; // Smartsheet slower than this: the follow-ups go with what we have

async function pullEnquiries() {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const r = await Promise.race([
      syncSmartsheet(prismaDb(db, PULL_MS), { changed: true }),
      new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error(`Smartsheet took over ${PULL_MS / 1000} seconds`)), PULL_MS); }),
    ]);
    if (!r.tender) throw new Error("Smartsheet is not connected here or did not answer");
    if (r.tender.inserted + r.tender.updated) changedOutside();
    return { new: r.tender.inserted, changed: r.tender.updated, ...(r.enquiryError ? { error: r.enquiryError } : {}) };
  } catch (e) {
    console.error("[EnquiryFollowup] reading Smartsheet", e);
    return { error: e instanceof Error ? e.message : String(e) };
  } finally {
    clearTimeout(timer);
  }
}

function options(req: Request) {
  const url = new URL(req.url);
  const only = url.searchParams.get("only")?.trim().toUpperCase();
  const to = url.searchParams.get("to");
  if (to && !(only && toWhatsAppNumber(to))) throw new Error("?to= needs ?only=NAME and a number with its country code");
  return { only, to };
}
const failed = (e: unknown) => Response.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 });

export async function GET(req: Request) {
  if (!authorized(req)) return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  try {
    const { only, to } = options(req);
    const sql = prismaDb(db);
    const { rows } = await sql.query(`SELECT person, docket, resend_after, escalated_at FROM enquiry_followup WHERE state = 'waiting' AND test = $1`, [!!to]);
    const all = await followupMessages(sql, new Map(rows.map((r) => [r.person, r.docket])), undefined, new Set(rows.filter((r) => heldAsk(r as never)).map((r) => r.person)));
    return Response.json({ ok: true, sent: 0, preview: all.filter((m) => !only || m.name === only).map((m) => (to ? { ...m, to: toWhatsAppNumber(to) } : m)) });
  } catch (e) {
    return failed(e);
  }
}

export async function POST(req: Request) {
  if (!authorized(req)) return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  const off = await switchedOff("enquiry-followup");
  if (off) return off;
  try {
    const opt = options(req);
    const sql = prismaDb(db);
    const save = (actor: string, docket: string, field: "status" | "reverseAuction" | "lostStillScope", value: string) => updateField(db, actor, docket, field, value);
    const enquiries = opt.only ? null : await pullEnquiries();
    // Replies first, so an answered person gets the next docket now; the queue missing must not stop the sends.
    const replies = await readReplies({ db: sql, client: followupClient, notify: withNotifier, save }, readReplyQueue).catch((e) => {
      console.error("[EnquiryFollowup] reading replies", e);
      return { error: e instanceof Error ? e.message : String(e) };
    });
    if ("answered" in replies && replies.answered.length) changedOutside();
    await rejudge({ db: sql, client: followupClient }).catch((e) => console.error("[EnquiryFollowup] reading unread replies again", e));
    if (!opt.only) await statusCallBacks({ db: sql, client: followupClient }).catch((e) => console.error("[EnquiryFollowup] reading call-backs typed into Status", e));
    // What others sent to Puja's own number is kept for the WhatsApp Tasks tab (user, 21-Dec-26); an unset or missing queue stops nothing.
    await readPersonal(sql, readPersonalQueue, parseInbound).catch((e) => console.error("[EnquiryFollowup] reading Puja's messages", e));
    const run = await withNotifier((publish) => runFollowups({ db: sql, publish, save }, opt));
    // Target prices the parties asked for (Puja, 16-Dec-26): its failure never fails the follow-ups. Not in a one-person or test run.
    const targets = opt.only ? null : await withNotifier((publish) => runTargetOffers({ db: sql, publish, client: followupClient, manager: escalateTo() })).catch((e) => {
      console.error("[TargetOffer]", e);
      return { error: e instanceof Error ? e.message : String(e) };
    });
    // Orders that came to us with no contract booked, once a day to those who book (user, 23-Dec-26): on its own too.
    const bookings = opt.only ? null : await withNotifier((publish) => remindBookings({ db: sql, publish })).catch((e) => {
      console.error("[BookingReminder]", e);
      return { error: e instanceof Error ? e.message : String(e) };
    });
    console.log(`[EnquiryFollowup] Smartsheet ${JSON.stringify(enquiries)}; ${run.sent.length} sent, ${run.waiting.length} waiting, ${run.escalated.length} escalated, ${run.failed.length} failed, no phone: ${run.noPhone.join(", ") || "-"}`);
    // People without a phone are listed in noPhone; that alone does not fail the run (as laser-tender).
    return Response.json({ ok: run.failed.length === 0, enquiries, replies, targets, bookings, ...run }, { status: run.failed.length ? 502 : 200 });
  } catch (e) {
    console.error("[EnquiryFollowup]", e);
    return failed(e);
  }
}

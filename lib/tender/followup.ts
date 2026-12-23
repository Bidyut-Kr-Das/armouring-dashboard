// Enquiry follow-up asks and WhatsApp replies (user, 15-Dec-26). Each person is asked about ONE docket (readFollowups) and the next
// is asked after a reply that a small model judges a real answer, or at once when a newer enquiry gets its quotation number: the
// latest always goes first, the unanswered older one comes back in its turn (user, 17-Dec-26). A docket allocated to several people goes
// to one of them, and to nobody else until that person replies (user, 17-Dec-26). Every ask is a row of enquiry_followup (the record). Each
// job run re-sends a waiting ask once 20 minutes have passed with no reply; when that second message also has no reply for 20
// minutes the manager is told once, and the same message keeps going to the person every 20 minutes, headed "escalated to your
// manager", until they reply or the Status is filled (user, 16-Dec-26; before: dropped for the next docket).
// Replies are read by each job run from Evolution's RabbitMQ queue of the reminder-bot WhatsApp the asks go out on (readReplies),
// or posted to /api/whatsapp/inbound; the status they give is saved to the docket with updateField.
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { gtpEnv } from "../gtp/env.ts";
import { followupMessages, noQuotation, toWhatsAppNumber, type WhatsAppNotification } from "./allocation-reminder.ts";
import { LASER_TENDER_SQL } from "./laser-tender.ts";
import { MAX_TEXT } from "./enquiry-edit.ts";
import type { MessagesClient } from "./mail-extract.ts";
import type { Db } from "./sql.ts";
import { isPuja, logReply, logTaskReply, pujaPhone } from "./whatsapp-log.ts";

export type Publish = (payload: WhatsAppNotification) => Promise<boolean>;
export type Save = (actor: string, docket: string, field: "status" | "reverseAuction" | "lostStillScope", value: string) => Promise<{ success: boolean; error?: string }>;
export interface Deps { db: Db; publish: Publish; save: Save; now?: Date }
export type Ask = { id: string; person: string; phone: string; docket: string; sends: number; first_sent_at: Date; last_sent_at: Date; reply_at: Date | null; escalated_at: Date | null; test: boolean; no_response_count: number; resend_after: Date | null; state: string; reply_text: string | null; call_back_at?: Date | null };

const RESEND_MS = 18 * 60_000; // every 20-minute run: a run seconds early must not skip to the next one (8 of 21 re-sends went after 40 minutes)
const FIRST_HOUR = 10; // India time: nothing is sent to anyone before 10 am (user, 16-Dec-26)
/** 9 am India time the next day: ready before that day's first send at 10 am (no runs on Sunday, so Monday's). */
export function nextDayMorning(now: Date): Date {
  const ist = new Date(now.getTime() + 330 * 60_000);
  return new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() + 1, 9, 0) - 330 * 60_000);
}
/** Puja Agarwal, the manager told about unanswered and negative follow-ups (user, 15-Dec-26). */
/**
 * The call-back moment a reply named, read by the judge as "YYYY-MM-DD HH" (India time, 24-hour), to the hour (user, 17-Dec-26):
 * no hour given = 10 am, the first send of the day. null when there is none or it cannot be read.
 */
export function callBackTime(v: string | null | undefined): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2})(?::(\d{2}))?)?/.exec(v?.trim() ?? "");
  if (!m) return null;
  const [y, mo, day, h] = [+m[1], +m[2], +m[3], m[4] === undefined ? FIRST_HOUR : +m[4]];
  if (mo < 1 || mo > 12 || day < 1 || day > 31 || h > 23) return null;
  return new Date(Date.UTC(y, mo - 1, day, h, +(m[5] ?? 0)) - 330 * 60_000);
}
const MONTHS = "jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec";
const DATE_WORDS = new RegExp([
  `(?<![\\d./+-])(\\d{1,2})(?:[./](\\d{1,2})|[./-](\\d{1,2})[./-](\\d{4}|\\d{2}))(?!\\d|[./-]\\d|\\s*(?:${MONTHS}|[ap]\\.?m\\b|days?\\b))`,
  `\\b(\\d{1,2})\\s*(?:st|nd|rd|th)?\\s*(?:of\\s+)?(${MONTHS})[a-z]*(?:[\\s,.'-]*(\\d{4}|\\d{2})(?!\\d|[.:/]\\d|\\s*[ap]\\.?m\\b))?`,
  "\\b(today)\\b", "\\b(tomorrow)\\b"].join("|"), "i");
/**
 * The call-back day and time written in the text ("CALL BACK 23.12.2026 5 PM", "call back 27/12", "call 28th dec", "call tomorrow 3 pm"), as "YYYY-MM-DD HH:MM" India time, for
 * when the judge cannot be reached (no API credit 18 to 23-Dec-26: no call-back was scheduled). Notes are kept newest first, with // between: the first that speaks of a call counts.
 * `dated`: `now` is the day it was written; without it a time alone, "today" and "tomorrow" cannot be dated.
 * shortcut: no weekdays or "after 2 days" / "jan first week"; the judge reads those.
 */
export function writtenCallBack(text: string, now: Date, dated = true): string | null {
  for (const note of text.split(/\/{2,}/)) {
    if (/\b(closed|regret\w*|cancel\w*|lost)\b|\border\s+(placed?|received)\b/i.test(note)) return null; // over
    const call = /\b(?:call\w*|cb|follow\w*)\b/i.exec(note);
    if (!call) continue;
    const said = note.slice(call.index + call[0].length);
    const d = DATE_WORDS.exec(said), t = /(?<![\d./])(\d{1,2})(?:[.:](\d{2}))?\s*([ap])\.?\s?m\b/i.exec(said);
    if ((!d || d[8] || d[9]) && (!dated || !(d || t))) return null;
    const day = new Date(now.getTime() + 330 * 60_000);
    day.setUTCHours(0, 0, 0, 0);
    if (d?.[9]) day.setUTCDate(day.getUTCDate() + 1);
    if (d && !d[8] && !d[9]) {
      const dd = +(d[1] ?? d[5]), mo = d[6] ? MONTHS.split("|").indexOf(d[6].toLowerCase()) : +(d[2] ?? d[3]) - 1, y = d[4] ?? d[7], base = day.getTime();
      const on = (year: number) => Date.UTC(year, mo, dd);
      // no year: the one that puts the day nearest ("3/01" written in December is next January)
      const at = y ? on(y.length === 2 ? 2000 + +y : +y) : [-1, 0, 1].map((n) => on(day.getUTCFullYear() + n)).sort((a, b) => Math.abs(a - base) - Math.abs(b - base))[0];
      day.setTime(at);
      if (mo < 0 || mo > 11 || day.getUTCMonth() !== mo || day.getUTCDate() !== dd) return null;
    }
    const h = t && +t[1] >= 1 && +t[1] <= 12 && +(t[2] ?? 0) < 60 ? (+t[1] % 12) + (/p/i.test(t[3]) ? 12 : 0) : null;
    return `${day.toISOString().slice(0, 10)} ${h === null ? `${FIRST_HOUR}:00` : `${String(h).padStart(2, "0")}:${t![2] ?? "00"}`}`;
  }
  return null;
}
/** "Wed 17 Dec 2026, 14:00" India time: the judge's today, so "monday" or "tomorrow 3 pm" can be dated. */
const istNow = (now: Date) => {
  const t = new Date(now.getTime() + 330 * 60_000);
  return `${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][t.getUTCDay()]} ${t.toISOString().slice(0, 10)}, ${String(t.getUTCHours()).padStart(2, "0")}:00`;
};

export const escalateTo = pujaPhone;

const whatsapp = (to: string, text: string): WhatsAppNotification => ({ id: randomUUID(), version: 1, notification_platform: "whatsapp", type: "whatsapp_text", sender: "reminder_engine", recipient: { to }, text });

/** An ask brought back by a call-back time or a "no response" reply: no newer enquiry goes before it until it went twice unanswered and the manager was told. */
export const heldAsk = (a: Pick<Ask, "resend_after" | "escalated_at">) => !!a.resend_after && !a.escalated_at;

/** One WhatsApp to the manager about an ask; a test ask's goes to its own test phone, so the manager is not messaged in tests. */
async function escalate(d: Deps, now: Date, ask: Ask, why: string, party: string | null, reply?: string, note?: string) {
  // Laser Tender: the manager is never messaged about it (Puja, 21-Dec-26), also not on a late reply to an ask sent before that day.
  if ((await d.db.query(`SELECT 1 FROM "SmartsheetTender" t LEFT JOIN enquiry e ON btrim(e.docket_no) = t."docketNumber" AND e.deleted_at IS NULL
                          WHERE t."docketNumber" = $1 AND ${LASER_TENDER_SQL()}`, [ask.docket])).rows.length) return false;
  const text = `*Enquiry follow-up: please check*\nWhy: ${why}\nDocket: ${ask.docket}\nParty: ${party ?? "-"}\nPerson: ${ask.person}` +
    (reply ? `\nTheir reply: "${reply}"` : "") + (note ? `\nNote: ${note}` : "");
  const ok = await d.publish(whatsapp(ask.test ? ask.phone : escalateTo(), text));
  if (ok) await d.db.query(`UPDATE enquiry_followup SET escalated_at = $2, escalation_note = $3 WHERE id = $1`, [ask.id, now, why]);
  return ok;
}

/**
 * One job run: per person, re-send the waiting ask (20 minutes after the first send; 20 minutes after the second the manager is told, and it goes on every 20 minutes, marked escalated),
 * or ask about the next docket. `to` (with `only`) = a test to another number: its asks are kept apart (test = true).
 */
export async function runFollowups(d: Deps, opt: { only?: string; to?: string | null } = {}) {
  const now = d.now ?? new Date();
  const test = !!opt.to;
  const setAside = (a: Ask) => d.db.query(`UPDATE enquiry_followup SET state = 'closed', escalation_note = CASE WHEN resend_after IS NULL THEN escalation_note ELSE $2 END WHERE id = $1`, [a.id, NO_REPLY]);
  // Status filled on the dashboard meanwhile: that ask is over. One asked again after a "no response" reply holds that reply as
  // its Status: over only when the Status is changed from it.
  // Its call-back is over with it, or the docket would come back each time the Status is edited.
  await d.db.query(`UPDATE enquiry_followup f SET state = 'closed', call_back_at = NULL FROM "SmartsheetTender" t
                     WHERE f.state = 'waiting' AND t."docketNumber" = f.docket AND NULLIF(btrim(t.status), '') IS NOT NULL
                       AND (f.resend_after IS NULL OR btrim(t.status) IS DISTINCT FROM btrim(f.reply_text))`);
  if (!test && new Date(now.getTime() + 330 * 60_000).getUTCHours() < FIRST_HOUR)
    return { people: 0, sent: [], waiting: [], escalated: [], failed: [], noPhone: [], noQuotation: [] };
  const asks = new Map(((await d.db.query(`SELECT * FROM enquiry_followup WHERE state = 'waiting' AND test = $1`, [test])).rows as Ask[]).map((a) => [a.person, a]));
  // Government utility / Laser Tender dockets are never followed up nor escalated (Puja, 21-Dec-26): an ask already open on one is let go.
  const laserTender = new Set(((await d.db.query(`SELECT t."docketNumber" AS docket FROM "SmartsheetTender" t LEFT JOIN enquiry e ON btrim(e.docket_no) = t."docketNumber" AND e.deleted_at IS NULL
                                                  WHERE t."docketNumber" = ANY($1::text[]) AND ${LASER_TENDER_SQL()}`, [[...asks.values()].map((a) => a.docket)])).rows as { docket: string }[]).map((r) => r.docket));
  // Closed in the table too: left waiting, it would hide the person's next ask in later runs.
  if (laserTender.size) await d.db.query(`UPDATE enquiry_followup SET state = 'closed' WHERE state = 'waiting' AND test = $1 AND docket = ANY($2::text[])`, [test, [...laserTender]]);
  for (const [person, a] of asks) if (laserTender.has(a.docket)) asks.delete(person);
  // Sent twice and 20 minutes more with no reply: the manager is told once; the person is asked the same docket again below,
  // marked escalated (user, 16-Dec-26). Not told (queue down): tried again next run.
  const escalated: string[] = [];
  for (const [person, a] of asks) {
    if ((opt.only && person !== opt.only) || a.escalated_at || a.sends < 2 || now.getTime() - new Date(a.last_sent_at).getTime() < RESEND_MS) continue;
    if (a.resend_after && now < new Date(a.resend_after)) continue;
    const party = ((await d.db.query(`SELECT "partyName" AS party FROM "SmartsheetTender" WHERE "docketNumber" = $1`, [a.docket])).rows[0]?.party as string | null) ?? null;
    if (!(await escalate(d, now, a, STILL_ASKED, party))) continue;
    a.escalated_at = now;
    escalated.push(`${person}: ${a.docket}`);
  }
  // A docket parked by a "no response" reply comes back from the next morning as the person's next one: never in place of a docket
  // they have not answered yet (user, 16-Dec-26). Not when its Status was changed from that reply, nor after a second "no response"
  // or two unanswered messages.
  // A call-back whose hour has come (user, 17-Dec-26) goes before any other, at that hour, also when the docket being asked is unanswered (user, 23-Dec-26):
  // that one is still pending, so it comes back in its turn. The latest due goes first, so days-old ones never hold up today's: an older call-back not yet told to the manager steps back and returns after it. A Status changed since is
  // decided by the judge first (statusCallBacks; user, 22-Dec-26); one the judge could not read still comes, asked with the Status as it
  // stands (ENQ-22514 never came back: a typo in its Status had been corrected).
  const back = (await d.db.query(`SELECT DISTINCT ON (f.person) f.*, COALESCE(NULLIF(btrim(t.status), ''), f.reply_text) AS status_now FROM enquiry_followup f JOIN "SmartsheetTender" t ON t."docketNumber" = f.docket
                                    LEFT JOIN enquiry e ON btrim(e.docket_no) = t."docketNumber" AND e.deleted_at IS NULL
                                    WHERE f.state = 'closed' AND f.test = $1 AND f.escalation_note IS DISTINCT FROM $3 AND NOT ${LASER_TENDER_SQL()}
                                      AND ((f.call_back_at IS NOT NULL AND f.call_back_at <= $2)
                                        OR (btrim(t.status) = btrim(f.reply_text) AND f.verdict = 'no_response' AND f.no_response_count = 1 AND f.resend_after <= $2))
                                    ORDER BY f.person, f.call_back_at DESC NULLS LAST, f.resend_after, f.first_sent_at`, [test, now, NO_REPLY])).rows as (Ask & { status_now: string | null })[];
  for (const b of back) {
    const cur = asks.get(b.person);
    if (opt.only && b.person !== opt.only) continue;
    const held = !!cur && heldAsk(cur);
    if (cur && (!b.call_back_at || (held && !(cur.call_back_at && new Date(cur.call_back_at) < new Date(b.call_back_at))))) continue;
    if (cur && held) await d.db.query(`UPDATE enquiry_followup SET state = 'closed' WHERE id = $1`, [cur.id]); // its call-back stays: it returns
    else if (cur) await setAside(cur);
    await d.db.query(`UPDATE enquiry_followup SET state = 'waiting', sends = 0, escalated_at = NULL, reply_text = $2 WHERE id = $1`, [b.id, b.status_now]); // a new round: escalated afresh if unanswered
    asks.set(b.person, { ...b, state: "waiting", sends: 0, escalated_at: null, reply_text: b.status_now });
  }
  const hold = new Set([...asks].filter(([, a]) => heldAsk(a)).map(([p]) => p));
  const skip = new Map<string, Set<string>>();
  for (const r of (await d.db.query(`SELECT person, docket FROM enquiry_followup WHERE state = 'closed' AND test = $1 AND escalation_note = $2`, [test, NO_REPLY])).rows as { person: string; docket: string }[])
    if (!(hold.has(r.person) && asks.get(r.person)!.docket === r.docket)) // a call-back named later brings a dropped docket back
      skip.set(r.person, (skip.get(r.person) ?? new Set()).add(r.docket));
  const due = (await followupMessages(d.db, new Map([...asks].map(([p, a]) => [p, a.docket])), skip, hold, opt.only)).filter((m) => !opt.only || m.name === opt.only);
  const run = { people: due.length, sent: [] as string[], waiting: [] as string[], escalated, failed: [] as string[], noPhone: [] as string[], noQuotation: [] as string[] };
  for (const m of due) {
    let ask = asks.get(m.name);
    if (ask && ask.docket !== m.docket) {
      // No longer pending for them, or a newer enquiry goes first. One asked again (call-back, next morning) is done: the manager was told.
      await setAside(ask);
      ask = undefined;
    }
    const to = opt.to ? toWhatsAppNumber(opt.to) : m.to;
    const label = `${m.name}: ${m.docket}`;
    if (!to) { run.noPhone.push(m.name); continue; }
    if (ask && ask.resend_after && now < new Date(ask.resend_after)) { run.waiting.push(label); continue; } // "no response": tomorrow
    if (ask && ask.sends > 0 && now.getTime() - new Date(ask.last_sent_at).getTime() < RESEND_MS) { run.waiting.push(label); continue; }
    const third = !!ask && ask.sends >= 2;
    if (third && !ask?.escalated_at) { run.waiting.push(label); continue; } // the manager could not be told yet: do not say so
    if (!(await d.publish(whatsapp(to, third ? ESCALATED + m.text : m.text)))) { run.failed.push(label); continue; }
    if (ask) await d.db.query(`UPDATE enquiry_followup SET sends = sends + 1, last_sent_at = $2, phone = $3 WHERE id = $1`, [ask.id, now, to]);
    else await d.db.query(`INSERT INTO enquiry_followup (id, person, phone, docket, sends, first_sent_at, last_sent_at, test) VALUES ($1, $2, $3, $4, 1, $5, $5, $6)`, [randomUUID(), m.name, to, m.docket, now, test]);
    run.sent.push(label);
  }
  if (!test && !opt.only) run.noQuotation = await tellNoQuotation(d, now);
  return run;
}

const NO_QUOTE = "no quotation number for 2 days";
/** Dockets dropped under the rule before 16-Dec-26: still not asked again. */
const NO_REPLY = "no reply after 2 messages";
const STILL_ASKED = "no reply after 2 messages; they are still being asked every 20 minutes, newer enquiries first";
/** Above the same message once the manager is told (user, 16-Dec-26). */
const ESCALATED = "*ESCALATED TO YOUR MANAGER*\n*This enquiry has been escalated to your manager because you did not respond. You will get this message every 20 minutes until you reply.*\n\n";
/** Asked of the manager; the docket is not sent to the person again (user, 16-Dec-26). */
const NO_CONTACT = "contact number not available. What should be done about this enquiry?";

/**
 * Dockets with no quotation number 2 days after the enquiry date: one WhatsApp to the manager listing the new ones; each is told once
 * (an enquiry_followup row, state closed, escalation_note NO_QUOTE, is the record). They are not sent to the person (readFollowups).
 */
async function tellNoQuotation(d: Deps, now: Date): Promise<string[]> {
  const told = new Set(((await d.db.query(`SELECT docket FROM enquiry_followup WHERE escalation_note = $1`, [NO_QUOTE])).rows as { docket: string }[]).map((r) => r.docket));
  const late = (await noQuotation(d.db, now)).filter((r) => !told.has(r.docket));
  if (!late.length) return [];
  const lines = late.slice(0, 40).map((r) => `${r.docket} - ${r.party ?? "-"} - ${r.allocated} (enquiry ${r.date})`);
  const text = `*Enquiries without a quotation number for 2 days (${late.length})*\n${lines.join("\n")}` + (late.length > 40 ? `\n...and ${late.length - 40} more` : "");
  if (!(await d.publish(whatsapp(escalateTo(), text)))) return [];
  for (const r of late)
    await d.db.query(`INSERT INTO enquiry_followup (id, person, phone, docket, sends, first_sent_at, last_sent_at, state, escalated_at, escalation_note) VALUES ($1, $2, '', $3, 0, $4, $4, 'closed', $4, $5)`,
      [randomUUID(), r.allocated, r.docket, now, NO_QUOTE]);
  return late.map((r) => r.docket);
}

// ── Replies ────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** at: when it was sent on WhatsApp (Evolution's messageTimestamp), so a message read again by a later run is not judged twice.
 *  docket: the one in the follow-up message they replied to (WhatsApp's quoted message), when they used Reply. */
export interface Inbound { from: string; text: string; messageId: string | null; at?: Date; docket?: string }

/** `{ from, text, messageId? }`, or an Evolution API "messages.upsert" webhook. null = nothing to read (own message, group, no text). */
export function parseInbound(body: unknown): Inbound | null {
  const b = body as Record<string, any> | null; // eslint-disable-line @typescript-eslint/no-explicit-any
  if (b?.event === "messages.upsert") {
    const key = b.data?.key ?? {};
    if (key.fromMe === true || String(key.remoteJid ?? "").endsWith("@g.us")) return null;
    // remoteJidAlt first (remoteJid may be a @lid id), but whichever is the phone jid wins.
    const jid: string = [key.remoteJidAlt, key.remoteJid].find((j) => String(j ?? "").endsWith("@s.whatsapp.net")) ?? key.remoteJidAlt ?? key.remoteJid ?? "";
    const text = b.data?.message?.conversation ?? b.data?.message?.extendedTextMessage?.text;
    const ts = Number(b.data?.messageTimestamp);
    const quoted = (b.data?.contextInfo ?? b.data?.message?.extendedTextMessage?.contextInfo)?.quotedMessage;
    const quotedText = String(quoted?.conversation ?? quoted?.extendedTextMessage?.text ?? "");
    if (quotedText.startsWith("*Contract booking pending")) return null; // a reply to the booking list (./booking.ts) is no status of the docket being asked
    const docket = quotedText.match(/^\*Follow-up needed: (ENQ-[\w-]+)/m)?.[1];
    return typeof text === "string" && text.trim()
      ? { from: jid.split("@")[0].split(":")[0], text: text.trim(), messageId: typeof key.id === "string" ? key.id : null, ...(ts > 0 ? { at: new Date(ts * 1000) } : {}), ...(docket ? { docket } : {}) }
      : null;
  }
  if (typeof b?.from !== "string" || typeof b?.text !== "string" || !b.text.trim()) return null;
  return { from: b.from, text: b.text.trim(), messageId: typeof b.messageId === "string" ? b.messageId : null };
}

/**
 * The ask a message from this phone answers (last 10 digits compared, so 98..., 9198... and +91 98... all match): the docket they
 * replied to, also when it is no longer waiting (a late answer is kept, user, 16-Dec-26); without one, the waiting ask.
 */
export async function askAnswered(db: Db, from: string, docket?: string): Promise<Ask | null> {
  const tail = from.replace(/\D/g, "").slice(-10);
  if (tail.length < 10) return null;
  const { rows } = await db.query(`SELECT * FROM enquiry_followup WHERE right(phone, 10) = $1 AND CASE WHEN $2::text IS NULL THEN state = 'waiting' ELSE docket = $2 END
                                     ORDER BY (state = 'waiting') DESC, last_sent_at DESC LIMIT 1`, [tail, docket ?? null]);
  return (rows[0] as Ask) ?? null;
}

export const Verdict = z.object({
  verdict: z.enum(["update", "no_reply", "no_response", "issue"]),
  status: z.string().nullable(),
  reverseAuction: z.enum(["yes", "no"]).nullable(),
  lostStillScope: z.enum(["Lost", "Still Scope"]).nullable(),
  noContact: z.boolean(),
  callBackAt: z.string().nullable(),
  note: z.string(),
});
export type Verdict = z.infer<typeof Verdict>;

export const JUDGE_MODEL = "claude-haiku-5-5"; // the "mini llm" (user, 15-Dec-26)
export const COULD_NOT_JUDGE = "could not be judged automatically";
const JUDGE_SYSTEM = `You read one WhatsApp reply from a sales person who was asked for the current status of one sales enquiry (docket).
Return JSON only:
- verdict:
  "no_reply" ONLY when the message carries no information about the enquiry at all: a greeting, "ok", "thanks", "noted", "will check", "busy", an emoji, a question back.
  Anything else they say about the enquiry is an answer, however short or informal: "done", "quoted", "forwarded by X", "regretted as duplicate", "order received" are "update" (or "no_response" / "issue" below).
  "no_response" when the client could not be reached or gave no answer: "NR", "no response", "not responding", "switched off", "not reachable", "not picking up", "call back", "call back later", "call back next day".
  "issue" for a negative outcome or any other problem: still pending, waiting for approval or not getting approval, lost.
  "update" for a clear status of the enquiry.
- status: for "update", "no_response" or "issue", the status in short plain words taken from the reply; null for "no_reply".
- reverseAuction: "yes" or "no" only when the reply says whether a reverse auction applies; else null.
- lostStillScope: "Lost" when the reply says the enquiry is lost, "Still Scope" when it says it is still in scope; else null.
- noContact: true only when the reply says they do not have the client's contact details (phone number, email, contact person's details): "contact no not available", "no contact number", "number not given"; the verdict is then "issue". False when there is a number but no one answered it ("not reachable", "switched off", "contact person not available": "no_response").
- callBackAt: when the reply asks to follow up or call back at a given day or time ("call back monday 28th dec", "check on 20th", "tomorrow 3 pm",
  "after 2 days"), that moment in India time as "YYYY-MM-DD HH:MM" (24-hour; no hour said = "10:00"), dated from today as given; else null.
  "call back later" with no day or time is null.
- note: one line on why you chose the verdict.`;

export const followupClient = (): MessagesClient => new Anthropic(gtpEnv("ANTHROPIC_API_KEY") ? { apiKey: gtpEnv("ANTHROPIC_API_KEY") } : undefined); // as lib/gtp/auto

/** What the judge could not read: "issue", the raw text as the status, so a person looks at it; a call-back day written in it still counts. */
const unjudged = (reply: string, now: Date, dated?: boolean): Verdict => ({ verdict: "issue", status: reply, reverseAuction: null, lostStillScope: null, noContact: false, callBackAt: writtenCallBack(reply, now, dated), note: COULD_NOT_JUDGE });

/** The model gave "call 21/02", written in December, this year's February: a day over half a year back whose year is not in the text is next year's. */
const comingYear = (at: string | null, text: string, now: Date): string | null => {
  const t = callBackTime(at), y = at?.trim().slice(0, 4) ?? "";
  return t && now.getTime() - t.getTime() > 183 * 86_400_000 && !new RegExp(`[./-](?:${y}|${y.slice(2)})\\b|\\b${y}\\b`).test(text) ? at!.trim().replace(y, String(+y + 1)) : at;
};

/** The judge (client made on use). Any failure (no key, API error, refusal, bad JSON) = unjudged. */
export async function judgeReply(client: () => MessagesClient, reply: string, ctx: { docket: string; party: string | null; now?: Date }): Promise<Verdict> {
  try {
    const res = await client().messages.parse({
      model: JUDGE_MODEL,
      max_tokens: 500,
      thinking: { type: "disabled" },
      system: JUDGE_SYSTEM,
      messages: [{ role: "user", content: `Today in India: ${istNow(ctx.now ?? new Date())}.\nDocket ${ctx.docket}${ctx.party ? `, party ${ctx.party}` : ""}.\nTheir reply:\n${reply}` }],
      output_config: { format: zodOutputFormat(Verdict) },
    });
    const v = Verdict.safeParse(res.parsed_output);
    if (v.success) v.data.callBackAt = comingYear(v.data.callBackAt, reply, ctx.now ?? new Date());
    if (res.stop_reason === "end_turn" && v.success) return v.data.noContact ? { ...v.data, verdict: "issue" } : v.data; // never "no_response": that is asked again
  } catch (e) {
    console.error("[EnquiryFollowup] judge", e);
  }
  return unjudged(reply, ctx.now ?? new Date());
}

/**
 * A reply to a waiting ask: recorded and judged. no_reply ("ok", "will check") is an answer too: saved, the manager gets it as written, next docket (user, 16-Dec-26).
 * update / issue = the status (and Reverse Auction, Lost / Still Scope when given) saved to the docket, the ask answered,
 * an issue told to the manager, and that person's next docket asked at once. `notify` opens the WhatsApp queue only when needed.
 */
export async function handleReply(d: ReplyDeps, msg: Inbound) {
  let read: { ask: Ask; v: Verdict } | undefined;
  const log = (result: string, ok = true) => (read ? logReply(d.db, msg, read.ask, read.v, result, ok) : undefined);
  try {
    const out = await answerAsk(d, msg, (ask, v) => (read = { ask, v }));
    // Puja's answer to a task of the AI team is no follow-up reply, but it is kept (user, 21-Dec-26).
    if ("matched" in out && !out.matched && isPuja(msg.from)) await logTaskReply(d.db, msg);
    await log("error" in out && out.error ? out.error : "kept" in out ? "Not saved: the earlier answer is kept" : "Saved as the docket's Status", !("error" in out));
    return out;
  } catch (e) {
    await log(`Failed: ${e instanceof Error ? e.message : String(e)}`, false);
    throw e;
  }
}

/**
 * Replies the judge could not read (every reply from 18 to 22-Dec-26; the API key had no credit on 22-Dec-26) are read again, dated from the day they came, so a
 * call-back they named is not lost: the docket is parked till that hour, as in answerAsk.
 * While the judge is still down, a call-back day written in the reply is taken from its words, if the reply is still the docket's Status.
 * shortcut: only the call-back is restored (not a "no response" next-morning ask, Reverse Auction, Lost / Still Scope), widen if asked.
 */
export async function rejudge(d: Pick<ReplyDeps, "db" | "client">) {
  const rows = (await d.db.query(`SELECT f.id, f.docket, f.reply_text, f.reply_at, EXISTS (SELECT 1 FROM "SmartsheetTender" t WHERE t."docketNumber" = f.docket AND COALESCE(NULLIF(btrim(t.status), ''), btrim(f.reply_text)) = btrim(f.reply_text)) AS current
                                     FROM enquiry_followup f WHERE f.state = 'answered' AND f.verdict_note = $1 AND f.reply_text IS NOT NULL ORDER BY f.reply_at`, [COULD_NOT_JUDGE])).rows as { id: string; docket: string; reply_text: string; reply_at: Date | null; current: boolean }[];
  const parked: string[] = [];
  let unread = 0, asked = 0;
  for (const r of rows) {
    const down = unread >= JUDGE_DOWN;
    if (!down && asked++ === JUDGE_A_RUN) break;
    const v = down ? unjudged(r.reply_text, r.reply_at ?? new Date(), !!r.reply_at) : await judgeReply(d.client, r.reply_text, { docket: r.docket, party: null, now: r.reply_at ?? undefined });
    const failed = v.note === COULD_NOT_JUDGE;
    unread = failed ? unread + 1 : 0;
    const callBack = callBackTime(v.callBackAt);
    if (failed && !(callBack && r.current)) continue;
    await d.db.query(`UPDATE enquiry_followup SET verdict = $2, verdict_note = $3 WHERE id = $1`, [r.id, v.verdict, failed ? WRITTEN : v.note]);
    if (!callBack || !r.current) continue; // a newer Status decides (statusCallBacks)
    await d.db.query(`UPDATE enquiry_followup SET state = 'closed', call_back_at = $2, resend_after = $2, escalated_at = NULL WHERE id = $1`, [r.id, callBack]);
    parked.push(r.docket);
  }
  return parked;
}

/** Judge calls a run in each of rejudge and statusCallBacks (the job has 300 seconds); three unread in a row = the judge is down: the rest is read by writtenCallBack, or waits. */
const JUDGE_A_RUN = 25, JUDGE_DOWN = 3;
const WRITTEN = "call-back day taken from the words (the judge could not be reached)";
const PARK_A_RUN = 200; // rows written a run while the judge is down
const STATUS_READ = "read from Status";
const OLD_CALL_BACK_MS = 7 * 86_400_000;
/**
 * Call-backs typed into Status by hand (user, 22-Dec-26): a Status that speaks of calling back or following up is read once by the judge;
 * "tomorrow" is counted from the day the Status was last changed in this app (audit_log), else from today. A day it names parks the docket
 * till that hour for the first person it is allocated to who has a phone, as a reply naming one does; a docket without a quotation number is not read (an
 * enquiry_followup row, sends 0, is the record; a date over a week old when first read is let go, so months-old ones are not all asked).
 * A parked call-back whose Status was changed since: the judge decides by the Status as it stands (user, 22-Dec-26): a new day moves it,
 * no day ends it. Parked ones first; one the judge cannot read is tried again next run (runFollowups asks a due one anyway).
 */
export async function statusCallBacks(d: Pick<ReplyDeps, "db" | "client" | "now">) {
  const now = d.now ?? new Date();
  const rows = (await d.db.query(`
    SELECT f.id, f.person, t."docketNumber" AS docket, btrim(t.status) AS status, t."allocatedTo" AS allocated,
           (SELECT max(a.at) FROM audit_log a WHERE a.table_name = 'SmartsheetTender' AND a.pk = t."docketNumber" AND a.changes ? 'status') AS typed
      FROM "SmartsheetTender" t LEFT JOIN enquiry e ON btrim(e.docket_no) = t."docketNumber"
      LEFT JOIN enquiry_followup f ON f.docket = t."docketNumber" AND f.state = 'closed' AND f.call_back_at IS NOT NULL AND NOT f.test
     WHERE NULLIF(btrim(t.status), '') IS NOT NULL AND NULLIF(btrim(t."allocatedTo"), '') IS NOT NULL AND e.deleted_at IS NULL AND NOT ${LASER_TENDER_SQL()}
       AND NULLIF(btrim(t."quotationNumber"), '') IS NOT NULL AND (f.id IS NOT NULL OR t.status ~* '\\m(call|cb|follow)')
       AND NOT EXISTS (SELECT 1 FROM enquiry_followup x WHERE x.docket = t."docketNumber" AND NOT x.test AND (x.state = 'waiting' OR btrim(x.reply_text) = btrim(t.status)))
     ORDER BY f.id IS NULL, t."docketNumber" DESC`)).rows as { id: string | null; person: string | null; docket: string; status: string; allocated: string; typed: Date | null }[];
  const phone = new Set(((await d.db.query(`SELECT name, phone FROM tender_assignee`)).rows as { name: string; phone: string | null }[]).filter((a) => toWhatsAppNumber(a.phone)).map((a) => a.name.trim().toUpperCase()));
  const parked: string[] = [];
  let unread = 0, asked = 0, written = 0;
  for (const r of rows) {
    const down = unread >= JUDGE_DOWN;
    if ((!down && asked++ === JUDGE_A_RUN) || written === PARK_A_RUN) break;
    let v = down ? null : await judgeReply(d.client, r.status, { docket: r.docket, party: null, now: r.typed ?? now });
    if (!v || v.note === COULD_NOT_JUDGE) {
      unread++;
      v = { ...unjudged(r.status, r.typed ?? now, !!r.typed), note: WRITTEN };
      if (!v.callBackAt) continue;
      written++;
    } else unread = 0;
    const at = callBackTime(v.callBackAt);
    const who = r.allocated.split(",").map((n) => n.trim().toUpperCase()).filter(Boolean);
    if (r.id && who.includes(r.person!)) await d.db.query(`UPDATE enquiry_followup SET reply_text = $2, call_back_at = $3::timestamp, resend_after = COALESCE($3::timestamp, resend_after) WHERE id = $1`, [r.id, r.status, at]);
    else {
      if (r.id) await d.db.query(`UPDATE enquiry_followup SET call_back_at = NULL WHERE id = $1`, [r.id]); // allocated to someone else since: theirs now
      const keep = at && at.getTime() >= now.getTime() - OLD_CALL_BACK_MS ? at : null;
      await d.db.query(`INSERT INTO enquiry_followup (id, person, phone, docket, sends, first_sent_at, last_sent_at, state, reply_text, verdict, verdict_note, call_back_at, resend_after)
                        VALUES ($1, $2, '', $3, 0, $4, $4, 'closed', $5, $6, $7, $8::timestamp, $8::timestamp)`,
        [randomUUID(), who.find((n) => phone.has(n)) ?? who[0], r.docket, now, r.status, v.verdict, `${STATUS_READ}: ${v.note}`, keep]);
      if (!keep) continue;
    }
    if (at) parked.push(r.docket);
  }
  return parked;
}

const DOCKET = /ENQ-\d+(?:-\d+)*(?:-[A-Z])?\b/gi;
/** What our own list writes after a docket (othersText, ./allocation-reminder.ts), copied into the reply: no part of the update (user, 23-Dec-26). */
const LISTED = /^\s*,\s*(?:\d{1,2} [a-z]{3,4} \d{4}|no date)\s*,\s*(?:quotation\s+[\w/-]+(?:\s*,\s*L[\w/]+-\d+)*|not quoted yet)/i;
/**
 * A reply that names dockets, each followed by its update (user, 23-Dec-26): "ENQ-1 order next week. ENQ-2 lost" = one update per docket.
 * `rest`: the text before the first number, for the asked docket. Numbers in a row share the update after them ("ENQ-1, ENQ-2: lost").
 * Lines copied from our list lose its numbering, date and quotation; one copied with nothing added is no update.
 */
export function splitByDocket(text: string): { rest: string; parts: Map<string, string> } {
  const hits = [...text.matchAll(DOCKET)];
  const trim = (s: string) => s.replace(/^(?:[\s:;,.=\-–]|and\b|&)+|(?:[\s:;,\-–]|\band|&)+$/gi, "");
  const unnumbered = (s: string) => s.replace(/(^|\n)[ \t]*\d{1,2}[.)]\s*$/, "$1"); // the "2." before the next docket
  const parts = new Map<string, string>();
  let after = "";
  for (let i = hits.length - 1; i >= 0; i--) {
    const raw = text.slice(hits[i].index + hits[i][0].length, hits[i + 1]?.index), said = hits[i + 1] ? unnumbered(raw) : raw;
    const own = trim(trim(said.replace(LISTED, "")).replace(/^remarks?\s*[:;=\-–]/i, ""));
    if (!own && LISTED.test(said)) continue;
    after = own || after;
    const docket = hits[i][0].toUpperCase();
    if (after) parts.set(docket, parts.has(docket) ? `${after}\n${parts.get(docket)}` : after);
  }
  return { rest: trim(hits.length ? unnumbered(text.slice(0, hits[0].index)) : text), parts };
}

const Updates = z.object({ asked: z.string().nullable(), updates: z.array(z.object({ docket: z.string(), update: z.string() })) });
const PICK_SYSTEM = `A sales person was asked on WhatsApp for the status of one enquiry (the asked docket) and was also sent a numbered list of the party's other enquiries, each line as
"3. ENQ-22458-25-26, 11 Dec 2026, quotation LQ26Y-01289". Their reply names one or more dockets. Pick out what they say about each docket. Return JSON only:
- updates: one entry per docket they give an update for. docket: as written in the reply. update: their own words for that docket, copied exactly from the reply and complete (all dates, times, names and prices they give), nothing added or reworded.
  Leave out what they only copied from the list: the line number, the docket number, the enquiry date and the quotation number right after it, and a label such as "REMARKS :" or "Status -".
  An update said once for several dockets ("ENQ-1, ENQ-2: lost", "all of these are extended") goes in the entry of each of them. A docket line copied with nothing added has no entry.
- asked: their words, copied the same way, that are about the asked docket without naming it (such as a sentence before the list); null when there are none. A greeting or a line number is not an update.`;

/**
 * What a reply says of each docket it names, picked out by the small model (user, 23-Dec-26). Checked: only dockets the reply names, only words that are in the reply;
 * else, or when the model cannot be read, splitByDocket.
 */
export async function pickUpdates(client: () => MessagesClient, text: string, asked: string): Promise<ReturnType<typeof splitByDocket>> {
  const flat = (s: string) => s.replace(/\s+/g, " ").trim();
  try {
    const res = await client().messages.parse({
      model: JUDGE_MODEL,
      max_tokens: 4000,
      thinking: { type: "disabled" },
      system: PICK_SYSTEM,
      messages: [{ role: "user", content: `Asked docket: ${asked}.\nTheir reply:\n${text}` }],
      output_config: { format: zodOutputFormat(Updates) },
    });
    const v = Updates.safeParse(res.parsed_output);
    if (res.stop_reason === "end_turn" && v.success) {
      const named = new Set([...text.matchAll(DOCKET)].map((m) => m[0].toUpperCase())), all = flat(text);
      const updates = v.data.updates.map((u) => ({ docket: u.docket.trim().toUpperCase(), update: u.update.trim() })).filter((u) => u.update);
      const rest = v.data.asked?.trim() ?? "";
      if (updates.every((u) => named.has(u.docket) && all.includes(flat(u.update))) && all.includes(flat(rest))) {
        const parts = new Map<string, string>();
        for (const u of updates) parts.set(u.docket, parts.has(u.docket) ? `${parts.get(u.docket)}\n${u.update}` : u.update);
        return { rest, parts };
      }
      console.error("[EnquiryFollowup] pick: not the reply's own words or dockets", asked);
    }
  } catch (e) {
    console.error("[EnquiryFollowup] pick", e);
  }
  return splitByDocket(text);
}

/**
 * The other dockets a reply names (user, 23-Dec-26): each update is saved as the Status of its docket (with Reverse Auction and Lost / Still Scope
 * when it says so), only for a docket allocated to the person; the rest are named back to them. Returns the text left for the asked docket.
 */
async function saveNamed(d: ReplyDeps, msg: Inbound, ask: Ask, now: Date) {
  if (!msg.text.match(DOCKET)) return { text: msg.text, saved: [] as string[] };
  const { rest, parts } = await pickUpdates(d.client, msg.text, ask.docket);
  const own = [rest, parts.get(ask.docket.toUpperCase())].filter(Boolean).join("\n");
  parts.delete(ask.docket.toUpperCase());
  if (!parts.size) return { text: own || msg.text, saved: [] as string[] }; // no update for another docket
  const mine = new Set(((await d.db.query(`SELECT upper(t."docketNumber") AS docket FROM "SmartsheetTender" t WHERE upper(t."docketNumber") = ANY($1::text[])
      AND EXISTS (SELECT 1 FROM unnest(string_to_array(coalesce(t."allocatedTo", ''), ',')) n WHERE upper(btrim(n)) = $2)`, [[...parts.keys()], ask.person.toUpperCase()])).rows as { docket: string }[]).map((r) => r.docket));
  const saved: string[] = [], not: string[] = [];
  for (const [docket, text] of parts) {
    if (!mine.has(docket)) { not.push(docket); continue; }
    const update = text.slice(0, MAX_TEXT);
    const v = await judgeReply(d.client, update, { docket, party: null, now });
    for (const [field, value] of [["status", update], ["reverseAuction", v.reverseAuction], ["lostStillScope", v.lostStillScope]] as const)
      if (value && !(await d.save(`${ask.person} (WhatsApp reply)`, docket, field, value)).success && field === "status") not.push(docket);
    if (!not.includes(docket)) saved.push(docket);
  }
  if (not.length) await d.notify((publish) => publish(whatsapp(ask.phone, `Not saved: ${not.join(", ")}. A reply can update only the enquiries allocated to you; please check the docket number.`)));
  return { text: own, saved };
}

type ReplyDeps = Omit<Deps, "publish"> & { client: () => MessagesClient; notify: <T>(fn: (publish: Publish) => Promise<T>) => Promise<T> };

/** `judged` is told how the reply was read, as soon as it is. */
async function answerAsk(d: ReplyDeps, msg: Inbound, judged: (ask: Ask, v: Verdict) => void) {
  // A re-delivered message is not read again: after an answer the next ask waits on the same phone.
  if (msg.messageId && (await d.db.query(`SELECT 1 FROM enquiry_followup WHERE reply_message_id = $1`, [msg.messageId])).rows.length) return { matched: true, duplicate: true };
  const ask = await askAnswered(d.db, msg.from, msg.docket);
  if (!ask) return { matched: false };
  // Sent before this ask first went out, or before the reply already judged: not an answer to it (or read already). The first
  // send, not the last: a reply that comes just before a re-send of the same docket still answers it (user, 15-Dec-26).
  if (msg.at && (msg.at <= new Date(ask.first_sent_at ?? ask.last_sent_at) || (ask.reply_at && msg.at <= new Date(ask.reply_at)))) return { matched: true, duplicate: true };
  const now = d.now ?? new Date();
  const party = ((await d.db.query(`SELECT "partyName" AS party FROM "SmartsheetTender" WHERE "docketNumber" = $1`, [ask.docket])).rows[0]?.party as string | null) ?? null;
  const named = await saveNamed(d, msg, ask, now);
  if (!named.text) return { matched: true, docket: ask.docket, others: named.saved }; // only other dockets updated: the asked one is still asked
  const reply = named.text.slice(0, MAX_TEXT);
  const v = await judgeReply(d.client, reply, { docket: ask.docket, party, now });
  judged(ask, v);
  if (v.verdict === "no_reply" && ask.state !== "waiting" && ask.reply_text) {
    // An "ok" / "thanks" after the real answer does not replace that answer in Status.
    await d.db.query(`UPDATE enquiry_followup SET reply_at = $2, reply_message_id = $3 WHERE id = $1`, [ask.id, msg.at ?? now, msg.messageId]);
    return { matched: true, docket: ask.docket, verdict: v.verdict, note: v.note, kept: true };
  }
  // Marked as read only once its Status is saved: when the save fails, the message is sent here again and must not look read.
  // A reply that names no new time clears an earlier call-back, so the docket does not come back for it (user, 17-Dec-26).
  const read = () => d.db.query(`UPDATE enquiry_followup SET reply_text = $2, reply_at = $3, reply_message_id = $4, verdict = $5, verdict_note = $6, call_back_at = NULL WHERE id = $1`,
    [ask.id, reply, msg.at ?? now, msg.messageId, v.verdict, v.note]);

  const actor = `${ask.person} (WhatsApp reply)`;
  const callBack = callBackTime(v.callBackAt);
  if (callBack) {
    // A day and time named (user, 17-Dec-26): the reply is the Status, the docket waits till that hour and is then asked first;
    // the person gets their next docket now. Not counted as "no response", not told to the manager.
    const saves = [["status", reply], ["reverseAuction", v.reverseAuction], ["lostStillScope", v.lostStillScope]] as const;
    for (const [field, value] of saves) {
      if (!value) continue;
      const r = await d.save(actor, ask.docket, field, value);
      if (!r.success) return { matched: true, docket: ask.docket, verdict: v.verdict, error: `${field} not saved: ${r.error}` };
    }
    await read();
    await d.db.query(`UPDATE enquiry_followup SET state = 'closed', call_back_at = $2, resend_after = $2, escalated_at = NULL WHERE id = $1`, [ask.id, callBack]);
    const next = await d.notify((publish) => runFollowups({ ...d, publish, now }, { only: ask.person, to: ask.test ? ask.phone : null }));
    return { matched: true, docket: ask.docket, verdict: v.verdict, note: v.note, callBack, next };
  }
  if (v.verdict === "no_response") {
    // Saved as the latest update; asked again tomorrow; the second time the manager is told and the person moves on (user, 15-Dec-26).
    const r = await d.save(actor, ask.docket, "status", reply);
    if (!r.success) return { matched: true, docket: ask.docket, verdict: v.verdict, error: `status not saved: ${r.error}` };
    await read();
    if (ask.state !== "waiting" && Number(ask.no_response_count) > 0) return { matched: true, docket: ask.docket, verdict: v.verdict, note: v.note }; // said again while parked
    const count = Number(ask.no_response_count ?? 0) + 1;
    if (count < 2) {
      // Parked till the morning (runFollowups brings it back); the person gets their next docket now (user, 15-Dec-26).
      await d.db.query(`UPDATE enquiry_followup SET no_response_count = $2, resend_after = $3, state = 'closed' WHERE id = $1`, [ask.id, count, nextDayMorning(now)]);
      const next = await d.notify((publish) => runFollowups({ ...d, publish, now }, { only: ask.person, to: ask.test ? ask.phone : null }));
      return { matched: true, docket: ask.docket, verdict: v.verdict, note: v.note, again: nextDayMorning(now), next };
    }
    await d.db.query(`UPDATE enquiry_followup SET no_response_count = $2, state = 'closed' WHERE id = $1`, [ask.id, count]);
    const next = await d.notify(async (publish) => {
      const dp = { ...d, publish, now };
      await escalate(dp, now, ask, "no response from the client twice", party, reply, v.note);
      return runFollowups(dp, { only: ask.person, to: ask.test ? ask.phone : null });
    });
    return { matched: true, docket: ask.docket, verdict: v.verdict, note: v.note, escalated: true, next };
  }
  // Status = their reply as they wrote it (user, 15-Dec-26); the judge only fills Reverse Auction and Lost / Still Scope.
  const saves = [["status", reply], ["reverseAuction", v.reverseAuction], ["lostStillScope", v.lostStillScope]] as const;
  for (const [field, value] of saves) {
    if (!value) continue;
    const r = await d.save(actor, ask.docket, field, value);
    if (!r.success) return { matched: true, docket: ask.docket, verdict: v.verdict, error: `${field} not saved: ${r.error}` }; // stays waiting
  }
  await read();
  await d.db.query(`UPDATE enquiry_followup SET state = 'answered' WHERE id = $1`, [ask.id]);
  const next = await d.notify(async (publish) => {
    const dp = { ...d, publish, now };
    if (v.verdict === "no_reply") await escalate(dp, now, ask, "unsure reply, no clear status", party, reply, v.note);
    if (v.verdict === "issue") await escalate(dp, now, ask, v.noContact ? NO_CONTACT : v.note === COULD_NOT_JUDGE ? "reply could not be judged automatically" : "negative or pending reply", party, reply, v.note);
    return runFollowups(dp, { only: ask.person, to: ask.test ? ask.phone : null });
  });
  return { matched: true, docket: ask.docket, verdict: v.verdict, note: v.note, next };
}

// ── Reading replies from RabbitMQ ──────────────────────────────────────────────────────────────────────────────────────

/** Hands each queued WhatsApp event to `each` (notify.ts readReplyQueue); returns how many were read. */
export type ReplyQueue = (each: (body: unknown) => Promise<void>) => Promise<number>;

/**
 * Every message reminder-bot received since the last run, from Evolution's queue (only that number publishes to it). Kept: a
 * one-to-one text from a phone we asked, sent after that ask (handleReply); groups, our own messages and every other
 * sender are dropped unsaved.
 */
export async function readReplies(d: Parameters<typeof handleReply>[0], queue: ReplyQueue) {
  const answered: unknown[] = [];
  const read = await queue(async (body) => {
    const m = parseInbound(body);
    if (!m) return;
    const out = await handleReply(d, m);
    if (out.matched && !("duplicate" in out)) answered.push(out);
  });
  return { read, answered };
}

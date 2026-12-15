// The Status reminder's reading and wording (laser-tender lib/allocationReminder.ts): per allocated person, the dockets whose Status
// is still empty, one week (by enquiry date) per run. laser-tender sent it hourly on WhatsApp through the notification queue on the
// office LAN (its lib/tenderQueue.ts, app/api/scheduler/allocation-reminder). That weekly list is not sent from here: nothing counts
// runs or is scheduled (sendAllocationReminders and nextRun are not ported).
// Below it, the follow-up that replaces it here (user, 15-Dec-26): one enquiry per person at a time, Purchase first, with a link to a
// form; sent through the same queue (lib/tender/notify.ts) by /api/jobs/enquiry-followup, every 20 minutes until the Status is filled.
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { classifyTenderPurchase } from "./allocation.ts";
import type { Db } from "./sql.ts";

export interface PendingDocket { docket: string; week: string | null; weekLabel: string | null }

// laser-tender lib/allocationReminder.ts:11-25. Status and Allocated To are app-owned (SmartsheetTender); the enquiry date comes from `enquiry`, as on the list.
// `missing`: the follow-up's fields still empty: Status, Reverse Auction, Lost / Still Scope (not asked once a contract exists: the form shows
// Awarded). Contact No, Email Id and Email Subject Line are not theirs to fill (user, 15-Dec-26).
const empty = (col: string, label: string) => `CASE WHEN NULLIF(btrim(t.${col}), '') IS NULL THEN '${label}' END`;
const PENDING_SQL = `
  WITH p AS (
    SELECT t."docketNumber" AS docket, t."allocatedTo" AS allocated, NULLIF(btrim(t."partyName"), '') AS party,
           COALESCE(NULLIF(btrim(e.enquiry_category), ''), NULLIF(btrim(t."tenderPurchase"), '')) AS category,
           NULLIF(btrim(t.status), '') IS NULL AS no_status,
           array_to_string(ARRAY[${empty("status", "Status")}, ${empty('"reverseAuctionApplicable"', "Reverse Auction")},
             CASE WHEN NULLIF(btrim(t."contractNo"), '') IS NULL THEN ${empty('"LostStillScope"', "Lost / Still Scope")} END], ', ') AS missing,
           COALESCE(e.enquiry_date, CASE WHEN t."enquiryDate" ~ '^\\d{4}-\\d{2}-\\d{2}$' THEN t."enquiryDate"::date END) AS d
      FROM "SmartsheetTender" t
      LEFT JOIN enquiry e ON btrim(e.docket_no) = t."docketNumber"
     WHERE NULLIF(btrim(t."allocatedTo"), '') IS NOT NULL
       AND t."docketNumber" IS NOT NULL
       AND e.deleted_at IS NULL)
  SELECT docket, allocated, party, category, missing, to_char(d, 'YYYY-MM-DD') AS date, to_char(d, 'DD Mon YYYY') AS "dateLabel",
         to_char(date_trunc('week', d), 'YYYY-MM-DD') AS week,
         to_char(date_trunc('week', d), 'DD Mon YYYY') AS "weekLabel"
    FROM p WHERE no_status`;

/** laser-tender lib/allocationReminder.ts:28. Pending dockets per person (upper-cased name). "A, B" in Allocated To counts for both. */
export async function readPendingByPerson(db: Db): Promise<Map<string, PendingDocket[]>> {
  const { rows } = await db.query(PENDING_SQL);
  const byPerson = new Map<string, PendingDocket[]>();
  for (const r of rows as Array<PendingDocket & { allocated: string }>) {
    for (const name of r.allocated.split(",").map((n) => n.trim().toUpperCase()).filter(Boolean)) {
      if (!byPerson.has(name)) byPerson.set(name, []);
      byPerson.get(name)!.push({ docket: r.docket, week: r.week, weekLabel: r.weekLabel });
    }
  }
  return byPerson;
}

const plural = (n: number) => `${n} docket${n === 1 ? "" : "s"}`;

/**
 * laser-tender lib/allocationReminder.ts:46. The text for one week of the person's pending dockets: run 0 = newest week, then older,
 * dockets without a date last, then round again.
 */
export function buildReminderText(name: string, dockets: PendingDocket[], run: number): string {
  const weeks = new Map<string, PendingDocket[]>();
  for (const d of dockets) {
    const key = d.week ?? "";
    if (!weeks.has(key)) weeks.set(key, []);
    weeks.get(key)!.push(d);
  }
  const keys = [...weeks.keys()].sort((a, b) => (a === "" ? 1 : b === "" ? -1 : b.localeCompare(a)));
  const i = run % keys.length;
  const week = weeks.get(keys[i])!;
  const list = week.map((d) => d.docket).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const title = keys[i] ? `Week of ${week[0].weekLabel}` : "No enquiry date";
  return `*Status pending: ${title} (${plural(list.length)})*\n` +
    `Hi ${name}, please update the Status on the dashboard for:\n\n${list.join("\n")}\n\n` +
    `Week ${i + 1} of ${keys.length}, ${plural(dockets.length)} pending in all.`;
}

/** laser-tender lib/allocationReminder.ts:76. Digits with country code; null when unusable. */
export function toWhatsAppNumber(phone: string | null): string | null {
  const digits = phone?.replace(/\D/g, "") ?? "";
  return /^\d{8,15}$/.test(digits) ? digits : null;
}

// ── Follow-up, one enquiry at a time (user, 15-Dec-26) ──────────────────────────────────────────────────────────────────

/** The fields the follow-up form offers and asks for. */
export const FOLLOWUP_FIELDS = ["status", "reverseAuction", "lostStillScope"] as const;

export interface Followup { name: string; docket: string; category: string | null; party: string | null; dateLabel: string | null; missing: string; more: number }

/**
 * Per allocated person, the one enquiry to ask about now: of those whose Status is empty (user, 15-Dec-26: only those are due),
 * Purchase first, then the latest enquiry date (no date last; user, 15-Dec-26), then the higher docket. `missing` names what the message asks for. Filling
 * the Status drops it, so the next run asks about the next one: no state kept.
 */
export async function readFollowups(db: Db): Promise<Followup[]> {
  type Row = Omit<Followup, "name" | "more"> & { allocated: string; date: string | null };
  const byPerson = new Map<string, Row[]>();
  for (const r of (await db.query(PENDING_SQL)).rows as Row[]) {
    for (const name of r.allocated.split(",").map((n) => n.trim().toUpperCase()).filter(Boolean)) {
      if (!byPerson.has(name)) byPerson.set(name, []);
      byPerson.get(name)!.push(r);
    }
  }
  const purchase = (r: Row) => (classifyTenderPurchase(r.category) === "purchase" ? 0 : 1);
  return [...byPerson].map(([name, rows]) => {
    const [top] = rows.sort((a, b) => purchase(a) - purchase(b) || (b.date ?? "").localeCompare(a.date ?? "") || b.docket.localeCompare(a.docket, undefined, { numeric: true }));
    return { name, docket: top.docket, category: top.category, party: top.party, dateLabel: top.dateLabel, missing: top.missing, more: rows.length - 1 };
  });
}

export function buildFollowupText(f: Followup, link: string): string {
  return `*Follow-up needed: ${f.docket}${f.category ? ` (${f.category})` : ""}*\n` +
    `Hi ${f.name}, ${f.party ? `party: ${f.party}, ` : ""}enquiry date: ${f.dateLabel ?? "not given"}.\n` +
    `Still to fill: ${f.missing}.\nPlease fill all the fields here:\n${link}\n\n` +
    (f.more ? `${f.more} more pending after this one.` : "This is your last pending docket.");
}

// The form link's token: the docket and the person, signed, good for a week. Whoever holds it may edit that one docket.
const mac = (body: string, secret: string) => createHmac("sha256", secret).update(`enquiry-followup:${body}`).digest();
export const FOLLOWUP_LINK_DAYS = 7;

export function signFollowup(docket: string, name: string, secret: string, now = Date.now()): string {
  const body = Buffer.from(JSON.stringify([docket, name, now + FOLLOWUP_LINK_DAYS * 86_400_000])).toString("base64url");
  return `${body}.${mac(body, secret).toString("base64url")}`;
}

export function verifyFollowup(token: string, secret: string | undefined, now = Date.now()): { docket: string; name: string } | null {
  const [body, sig] = token.split(".");
  if (!secret || !body || !sig) return null;
  const given = Buffer.from(sig, "base64url");
  const want = mac(body, secret);
  if (given.length !== want.length || !timingSafeEqual(given, want)) return null;
  const [docket, name, exp] = JSON.parse(Buffer.from(body, "base64url").toString()) as [string, string, number];
  return exp > now ? { docket, name } : null;
}

/** Envelope of the notification-service (laser-tender lib/tenderQueue.ts:43); extra fields are rejected there. */
export type WhatsAppNotification = { id: string; version: 1; notification_platform: "whatsapp"; type: "whatsapp_text"; recipient: { to: string }; text: string };
export interface FollowupMessage extends Followup { to: string | null; text: string }

/** The messages due now, each with its form link; `to` is null when the person has no usable phone in tender_assignee. */
export async function followupMessages(db: Db, link: (f: Followup) => string): Promise<FollowupMessage[]> {
  const { rows } = await db.query(`SELECT name, phone FROM tender_assignee`);
  const phones = new Map((rows as Array<{ name: string; phone: string | null }>).map((r) => [r.name.trim().toUpperCase(), toWhatsAppNumber(r.phone)]));
  return (await readFollowups(db)).map((f) => ({ ...f, to: phones.get(f.name) ?? null, text: buildFollowupText(f, link(f)) }));
}

/** laser-tender lib/allocationReminder.ts:82 sendAllocationReminders, for the one-enquiry message. */
export async function sendFollowups(messages: FollowupMessage[], publish: (payload: WhatsAppNotification) => Promise<boolean>) {
  const run = { people: messages.length, sent: [] as string[], failed: [] as string[], noPhone: [] as string[] };
  for (const m of messages) {
    if (!m.to) { run.noPhone.push(m.name); continue; }
    const ok = await publish({ id: randomUUID(), version: 1, notification_platform: "whatsapp", type: "whatsapp_text", recipient: { to: m.to }, text: m.text });
    (ok ? run.sent : run.failed).push(`${m.name}: ${m.docket}`);
  }
  return run;
}

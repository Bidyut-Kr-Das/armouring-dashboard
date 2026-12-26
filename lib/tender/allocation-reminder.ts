// The Status reminder's reading and wording (laser-tender lib/allocationReminder.ts): per allocated person, the dockets whose Status
// is still empty, one week (by enquiry date) per run. laser-tender sent it hourly on WhatsApp through the notification queue on the
// office LAN (its lib/tenderQueue.ts, app/api/scheduler/allocation-reminder). That weekly list is not sent from here: nothing counts
// runs or is scheduled (sendAllocationReminders and nextRun are not ported).
// Below it, the follow-up that replaces it here (user, 15-Dec-26): one enquiry per person at a time, Purchase before the others and the latest first, answered by a
// WhatsApp reply; sent through the same queue (lib/tender/notify.ts) by /api/jobs/enquiry-followup (asks and replies: ./followup.ts).
import { createHmac, timingSafeEqual } from "node:crypto";
import { UTIL_KEY } from "../tables/utility.ts";
import { FILLED, WON_SQL } from "./allocation.ts";
import { PHONE_SPLIT } from "./party-contacts.ts";
import type { Db } from "./sql.ts";
import { LASER_TENDER_SQL } from "./laser-tender.ts";

export interface PendingDocket { docket: string; week: string | null; weekLabel: string | null }

// laser-tender lib/allocationReminder.ts:11-25. Status and Allocated To are app-owned (SmartsheetTender); the enquiry date comes from `enquiry`, as on the list.
// `missing`: the follow-up's fields still empty: Status, Reverse Auction, Lost / Still Scope (not asked once a contract exists: the form shows
// Awarded). Contact No, Email Id and Email Subject Line are not theirs to fill (user, 15-Dec-26).
const empty = (col: string, label: string) => `CASE WHEN NULLIF(btrim(t.${col}), '') IS NULL THEN '${label}' END`;
const PENDING_SQL = `
  WITH p AS (
    SELECT t."docketNumber" AS docket, t."allocatedTo" AS allocated, NULLIF(btrim(t."partyName"), '') AS party,
           COALESCE(NULLIF(btrim(e.enquiry_category), ''), NULLIF(btrim(t."tenderPurchase"), '')) AS category,
           NULLIF(btrim(t.status), '') IS NULL AS no_status, NULLIF(btrim(t.status), '') AS status,
           NULLIF(btrim(t."quotationNumber"), '') AS quotation,
           array_to_string(ARRAY[${empty("status", "Status")}, ${empty('"reverseAuctionApplicable"', "Reverse Auction")},
             CASE WHEN NULLIF(btrim(t."contractNo"), '') IS NULL THEN ${empty('"LostStillScope"', "Lost / Still Scope")} END], ', ') AS missing,
           COALESCE(e.enquiry_date, CASE WHEN t."enquiryDate" ~ '^\\d{4}-\\d{2}-\\d{2}$' THEN t."enquiryDate"::date END) AS d
      FROM "SmartsheetTender" t
      LEFT JOIN enquiry e ON btrim(e.docket_no) = t."docketNumber"
     WHERE NULLIF(btrim(t."allocatedTo"), '') IS NOT NULL
       AND t."docketNumber" IS NOT NULL
       AND e.deleted_at IS NULL
       AND NOT ${LASER_TENDER_SQL()})`+ /* government utility / Laser Tender: never followed up (Puja, 21-Dec-26) */ `
  SELECT docket, allocated, party, category, missing, to_char(d, 'YYYY-MM-DD') AS date, to_char(d, 'DD Mon YYYY') AS "dateLabel",
         to_char(date_trunc('week', d), 'YYYY-MM-DD') AS week,
         to_char(date_trunc('week', d), 'DD Mon YYYY') AS "weekLabel", status, no_status, quotation
    FROM p WHERE no_status OR docket = ANY($1::text[])`; // $1: dockets asked again although their Status is filled (a "no response" reply)

/** laser-tender lib/allocationReminder.ts:28. Pending dockets per person (upper-cased name). "A, B" in Allocated To counts for both. */
export async function readPendingByPerson(db: Db): Promise<Map<string, PendingDocket[]>> {
  const { rows } = await db.query(PENDING_SQL, [[]]);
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

/** pending: all of the person's dockets whose Status is empty, as Enquiries shows them with Assigned to = the person and Status = blank (user, 16-Dec-26).
 *  lastStatus: the Status saved from a "no response" reply, when the docket is asked again the next day. */
export interface Followup { name: string; docket: string; category: string | null; party: string | null; dateLabel: string | null; missing: string; pending: number; lastStatus?: string | null; others?: PartyOpen }

/**
 * Per allocated person, the one enquiry to ask about now: of those whose Status is empty (user, 15-Dec-26: only those are due),
 * Purchase first, the latest of them first, then the others (Tender, Budgetary, no type) the same way (user, 22-Dec-26; 17 to 22-Dec-26: the latest
 * first whatever its type): by enquiry date (no date last), then the higher docket.
 * `missing` names what the message asks for. `keep` (person -> docket): the docket already asked of that person: due also when its Status is
 * filled (asked again). A newer enquiry goes before it, unless the person is in `hold` (a call-back or next-morning ask; see heldAsk).
 * An enquiry allocated to several people is asked of one of them only (user, 17-Dec-26): until the one it was sent to replies, the others
 * get their own next enquiry; they are asked about it only if it is taken off that person. `first`: who picks first (a person being sent to now).
 */
export async function readFollowups(db: Db, keep = new Map<string, string>(), skip = new Map<string, Set<string>>(), hold = new Set<string>(), first?: string): Promise<Followup[]> {
  type Row = Omit<Followup, "name" | "pending" | "lastStatus"> & { allocated: string; date: string | null; status: string | null; no_status: boolean; quotation: string | null };
  const byPerson = new Map<string, Row[]>();
  const names = (r: Row) => r.allocated.split(",").map((n) => n.trim().toUpperCase()).filter(Boolean);
  // Who each docket was last sent to, with no reply yet. Dropped under the rule before 16-Dec-26 (skip): that person is not asked again, so it is free.
  const sentTo = new Map((await db.query(`SELECT DISTINCT ON (docket) docket, person FROM enquiry_followup WHERE NOT test AND sends > 0 AND reply_text IS NULL AND state <> 'answered'
                                           ORDER BY docket, (state = 'waiting') DESC, last_sent_at DESC`)).rows.map((r) => [r.docket as string, r.person as string]));
  const pending = new Map<string, number>();
  for (const r of (await db.query(PENDING_SQL, [[...keep.values()]])).rows as Row[]) {
    if (r.no_status) for (const name of new Set(r.allocated.split(",").map((n) => n.trim().toUpperCase()).filter(Boolean))) pending.set(name, (pending.get(name) ?? 0) + 1);
    if (!r.quotation) continue; // no quotation number yet: not asked (user, 15-Dec-26); noQuotation tells the manager after 2 days
    const asked = sentTo.get(r.docket);
    for (const name of names(r)) {
      if (asked && asked !== name && names(r).includes(asked) && !skip.get(asked)?.has(r.docket)) continue; // waiting for the reply of the one it was sent to
      if (!r.no_status && keep.get(name) !== r.docket) continue; // a filled Status is due only for whom it is asked again
      if (skip.get(name)?.has(r.docket)) continue; // gone twice unanswered and told to the manager: not asked again
      if (!byPerson.has(name)) byPerson.set(name, []);
      byPerson.get(name)!.push(r);
    }
  }
  // Those who can be messaged pick first, so a docket is never left with someone who has no phone.
  const phone = new Set(((await db.query(`SELECT name, phone FROM tender_assignee`)).rows as Array<{ name: string; phone: string | null }>).filter((r) => toWhatsAppNumber(r.phone)).map((r) => r.name.trim().toUpperCase()));
  const turn = (name: string) => (name === first ? 0 : phone.has(name) ? 1 : 2);
  const taken = new Set<string>();
  return [...byPerson].sort(([a], [b]) => turn(a) - turn(b)).flatMap(([name, all]) => {
    const rows = all.filter((r) => !taken.has(r.docket));
    if (!rows.length) return []; // all theirs are with someone else now
    const rest = (r: Row) => +!/purchase/i.test(r.category ?? ""); // Purchase before Tender and the others (user, 22-Dec-26)
    rows.sort((a, b) => rest(a) - rest(b) || (b.date ?? "").localeCompare(a.date ?? "") || b.docket.localeCompare(a.docket, undefined, { numeric: true }));
    const top = (hold.has(name) && rows.find((r) => r.docket === keep.get(name))) || rows[0];
    taken.add(top.docket);
    return { name, docket: top.docket, category: top.category, party: top.party, dateLabel: top.dateLabel, missing: top.missing, pending: pending.get(name) ?? 0, ...(top.no_status ? {} : { lastStatus: top.status }) };
  });
}

/** Due dockets still without a quotation number 2 or more days after the enquiry date (user, 15-Dec-26): told to the manager. */
export async function noQuotation(db: Db, today: Date): Promise<Array<{ docket: string; allocated: string; party: string | null; date: string }>> {
  const cutoff = new Date(today.getTime() + 330 * 60_000 - 2 * 86_400_000).toISOString().slice(0, 10); // India date, 2 days back
  return (await db.query(`SELECT docket, allocated, party, date FROM (${PENDING_SQL}) x WHERE no_status AND quotation IS NULL AND date <= $2 ORDER BY date, docket`, [[], cutoff])).rows as never;
}

/** The party's other open enquiries with no order (same contact number, recent): the newest OTHERS_SHOWN, and how many there are in all. */
export interface PartyOpen { total: number; rows: Array<{ docket: string; dateLabel: string | null; quotation: string | null }> }
const OTHERS_SHOWN = 10;
const OTHERS_MONTHS = 3;
// shortcut: a Status is free text, so an enquiry over is known by these words only; add a word when a closed one is listed.
const OVER = "\\m(closed|regret\\w*|cancel\\w*|lost|duplicate)\\M|\\morder\\s+(placed|received|awarded)\\M";

/**
 * Per asked docket, the same party's other open enquiries with no order that are allocated to the person asked (user, 23-Dec-26)
 * and that carry the same contact number in Sales Enquiry 3, of the last OTHERS_MONTHS months by enquiry date (user, 23-Dec-26): the person asked calls one
 * contact, who knows only their own recent enquiries. An asked docket with no number there ("NA") lists none. No order: no contract on the
 * enquiry nor on its quotation in ERP; not Lost, Duplicate, Transfer or Not Approved, nor over by its Status. Laser Tender stays out.
 */
export async function readPartyOpen(db: Db, due: Array<{ docket: string; name: string }>): Promise<Map<string, PartyOpen>> {
  const out = new Map<string, PartyOpen>();
  if (!due.length) return out;
  const { rows } = await db.query(`
    WITH won AS MATERIALIZED (${WON_SQL}),
         p AS MATERIALIZED (
           SELECT t."docketNumber" AS docket, t."allocatedTo" AS allocated, ${UTIL_KEY(`coalesce(nullif(btrim(e.party_name), ''), t."partyName")`)} AS party, e.enquiry_date AS d,
                  ARRAY(SELECT right(regexp_replace(x, '\\D', '', 'g'), 10) FROM regexp_split_to_table(t."salesContactNo", '${PHONE_SPLIT}') x WHERE length(regexp_replace(x, '\\D', '', 'g')) >= 6) AS phones,
                  coalesce(${FILLED('t."quotationNumber"')}, ${FILLED("e.quotation_no")}) AS quotation,
                  coalesce(${FILLED('t."contractNo"')}, ${FILLED("e.contract_no")}) IS NULL
                    AND 'lost' NOT IN (lower(btrim(coalesce(t."LostStillScope", ''))), lower(btrim(coalesce(e.lost_still_scope, ''))))
                    AND coalesce(e.accept_regret_transfer, '') !~* '^\\s*(duplicate|transfer|regret|not approved)'
                    AND coalesce(t.status, '') !~* '${OVER}'
                    AND nullif(btrim(e.smartsheet_docket_no), '') IS NULL -- an app docket that also has its Smartsheet docket is the same enquiry
                    AND NOT ${LASER_TENDER_SQL()} AS open
             FROM "SmartsheetTender" t LEFT JOIN enquiry e ON btrim(e.docket_no) = t."docketNumber"
            WHERE t."docketNumber" IS NOT NULL AND e.deleted_at IS NULL),
         o AS (
           SELECT a.docket AS asked, p.docket, p.d, p.quotation, count(*) OVER (PARTITION BY a.docket)::int AS total,
                  row_number() OVER (PARTITION BY a.docket ORDER BY p.d DESC NULLS LAST, p.docket DESC) AS n
             FROM unnest($1::text[], $2::text[]) AS ask(docket, person) JOIN p a ON a.docket = ask.docket JOIN p ON p.party = a.party AND p.docket <> a.docket
            WHERE a.party <> '' AND p.phones && a.phones AND p.d >= $3::date - interval '${OTHERS_MONTHS} months' AND p.open AND NOT EXISTS (SELECT 1 FROM won WHERE q = upper(p.quotation))
              AND EXISTS (SELECT 1 FROM unnest(string_to_array(coalesce(p.allocated, ''), ',')) n WHERE upper(btrim(n)) = ask.person))
    SELECT asked, docket, to_char(d, 'DD Mon YYYY') AS "dateLabel", quotation, total FROM o WHERE n <= ${OTHERS_SHOWN} ORDER BY asked, n`, [due.map((f) => f.docket), due.map((f) => f.name), new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10)]);
  for (const { asked, total, ...r } of rows) {
    if (!out.has(asked)) out.set(asked, { total, rows: [] });
    out.get(asked)!.rows.push(r);
  }
  return out;
}

/** A reply may name these dockets, each with its update (splitByDocket, ./followup.ts); without a number it is the asked docket's. */
const othersText = (docket: string, o?: PartyOpen) => !o ? "" :
  `*Other open enquiries of this party and contact number, last ${OTHERS_MONTHS} months, no order yet: ${o.total}*\n` +
  o.rows.map((r, i) => `${i + 1}. ${r.docket}, ${r.dateLabel ?? "no date"}, ${r.quotation ? `quotation ${r.quotation}` : "not quoted yet"}\n`).join("") +
  (o.total > o.rows.length ? `...and ${o.total - o.rows.length} more\n` : "") +
  `\nPlease ask the party about these too. To update one, reply with its docket number and the update. A reply without a docket number is saved for ${docket}.\n\n`;

// Answered by replying on WhatsApp, no form link (user, 15-Dec-26).
export function buildFollowupText(f: Followup): string {
  return `*Follow-up needed: ${f.docket}${f.category ? ` (${f.category})` : ""}*\n` +
    `Hi ${f.name}, ${f.party ? `party: ${f.party}, ` : ""}enquiry date: ${f.dateLabel ?? "not given"}.\n` +
    (f.lastStatus ? `Last update: "${f.lastStatus}". Please reply to this WhatsApp with the latest status of this enquiry ` : `Still to fill: ${f.missing}.\nPlease reply to this WhatsApp with the current status of this enquiry `) +
    `(and Reverse Auction yes / no, Lost / Still Scope, if known).\n\n` +
    othersText(f.docket, f.others) +
    (f.pending ? `Your pending follow-ups (enquiries with Status empty): ${f.pending}.` : "You have no other pending follow-up.");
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
/** One message for the notification service: a text, or a document it fetches from `file_url` and sends as `file_name`, with `text` beside it. */
export type WhatsAppNotification = { id: string; version: 1; notification_platform: "whatsapp"; sender: "reminder_engine"; recipient: { to: string }; text: string } & ({ type: "whatsapp_text" } | { type: "whatsapp_document"; file_url: string; file_name: string });
export interface FollowupMessage extends Followup { to: string | null; text: string }

/** The messages due now; `to` is null when the person has no usable phone in tender_assignee. `keep`, `skip`, `hold` and `first` as in readFollowups. */
export async function followupMessages(db: Db, keep?: Map<string, string>, skip?: Map<string, Set<string>>, hold?: Set<string>, first?: string): Promise<FollowupMessage[]> {
  const { rows } = await db.query(`SELECT name, phone FROM tender_assignee`);
  const phones = new Map((rows as Array<{ name: string; phone: string | null }>).map((r) => [r.name.trim().toUpperCase(), toWhatsAppNumber(r.phone)]));
  const due = await readFollowups(db, keep, skip, hold, first);
  const others = await readPartyOpen(db, due);
  return due.map((d) => {
    const f = { ...d, others: others.get(d.docket) };
    return { ...f, to: phones.get(f.name) ?? null, text: buildFollowupText(f) };
  });
}

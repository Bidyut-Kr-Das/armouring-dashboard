// Contract booking pending (user, 23-Dec-26): enquiries whose Status says the order came to us, with no contract number anywhere: not on the
// enquiry, not on its Smartsheet row, and none of its quotations is a contract in ERP (WON_SQL). Shown on Sales contract (its first tile,
// lib/tables/defs-contract.ts) and sent once a day to the two who book, on the run of /api/jobs/enquiry-followup.
import { randomUUID } from "node:crypto";
import { toWhatsAppNumber } from "./allocation-reminder.ts";
import { FILLED, WON_SQL } from "./allocation.ts";
import type { Publish } from "./followup.ts";
import { LASER_TENDER_SQL } from "./laser-tender.ts";
import type { Db } from "./sql.ts";

// shortcut: Status is free text, so an order is known by these words only; add a wording when a won enquiry is missed.
const ORDER_IS_OURS = "\\m(order|po)\\s+(already\\s+)?(received|recd|with\\s+us|(placed|given|awarded|issued)(\\s+(to|tp|with)\\s+us\\M|(?!\\s+(to|tp|top|with)\\M)))";
const NOT_OURS = "\\m(another|others?|declin\\w*|lost|cancel\\w*)\\M|\\m(if|once|when|after|till|until|before)\\s+(the\\s+)?(order|po)\\M";

/** One row per enquiry: docket, party, quotation, holder, status, date. Laser Tender stays out, as in every follow-up (Puja, 21-Dec-26). */
export const BOOKING_SQL = `SELECT t."docketNumber" AS docket, coalesce(nullif(btrim(e.party_name), ''), t."partyName") AS party, nullif(btrim(t."quotationNumber"), '') AS quotation,
         nullif(btrim(t."accountHolder"), '') AS holder, btrim(t.status) AS status, e.enquiry_date AS date
    FROM "SmartsheetTender" t LEFT JOIN enquiry e ON btrim(e.docket_no) = t."docketNumber"
   WHERE t."docketNumber" IS NOT NULL AND e.deleted_at IS NULL AND t.status ~* '${ORDER_IS_OURS}' AND t.status !~* '${NOT_OURS}'
     AND lower(btrim(coalesce(t."LostStillScope", ''))) <> 'lost' AND ${FILLED('t."contractNo"')} IS NULL AND ${FILLED("e.contract_no")} IS NULL AND NOT ${LASER_TENDER_SQL()}
     AND NOT EXISTS (SELECT 1 FROM (${WON_SQL}) w WHERE w.q = ANY(regexp_split_to_array(upper(btrim(coalesce(t."quotationNumber", ''))), '\\s*[,/]\\s*')))`;

/** Who books the contracts (names of tender_assignee). */
export const BOOKERS = ["TASHMITA", "AKASH"];
export const BOOKING_TITLE = "*Contract booking pending";
const SHOWN = 40;

export function bookingText(name: string, rows: { docket: string; party: string | null; quotation: string | null; holder: string | null }[]): string {
  return `${BOOKING_TITLE}: ${rows.length}*\nHi ${name}, these orders have come to us but have no contract number yet. Kindly book the order, and ask the account holder for the details.\n\n` +
    rows.slice(0, SHOWN).map((r, i) => `${i + 1}. ${r.docket}, ${r.party ?? "-"}, ${r.quotation ? `quotation ${r.quotation}` : "no quotation number"}. Account holder: ${r.holder ?? "not given"}\n`).join("") +
    (rows.length > SHOWN ? `...and ${rows.length - SHOWN} more\n` : "") +
    `\nThis message comes once a day until the contract number is filled. No reply is needed here.`;
}

/** Once a day (India), from 10 am: the whole list to each booker. A message the queue did not take is tried again on the next run. */
export async function remindBookings({ db, publish, now = new Date() }: { db: Db; publish: Publish; now?: Date }) {
  const run = { pending: 0, sent: [] as string[], failed: [] as string[], noPhone: [] as string[] };
  const ist = new Date(now.getTime() + 330 * 60_000);
  if (ist.getUTCHours() < 10) return run;
  const today = ist.toISOString().slice(0, 10);
  const rows = (await db.query(`${BOOKING_SQL} ORDER BY date DESC NULLS LAST, docket DESC`)).rows as Parameters<typeof bookingText>[1];
  run.pending = rows.length;
  if (!rows.length) return run;
  const phones = new Map(((await db.query(`SELECT name, phone FROM tender_assignee`)).rows as { name: string; phone: string | null }[]).map((r) => [r.name.trim().toUpperCase(), toWhatsAppNumber(r.phone)]));
  for (const name of BOOKERS) {
    const to = phones.get(name);
    if (!to) { run.noPhone.push(name); continue; }
    const key = `booking_reminder:${name}`;
    // Taken before it is sent, so two runs at once send one message.
    const mine = await db.query(`INSERT INTO settings (key, value, updated_by, updated_at) VALUES ($1, to_jsonb($2::text), 'booking reminder', now())
      ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now() WHERE settings.value IS DISTINCT FROM EXCLUDED.value RETURNING key`, [key, today]);
    if (!mine.rows.length) continue;
    const ok = await publish({ id: randomUUID(), version: 1, notification_platform: "whatsapp", type: "whatsapp_text", sender: "reminder_engine", recipient: { to }, text: bookingText(name, rows) }).catch(() => false);
    if (!ok) await db.query(`DELETE FROM settings WHERE key = $1`, [key]);
    (ok ? run.sent : run.failed).push(name);
  }
  return run;
}

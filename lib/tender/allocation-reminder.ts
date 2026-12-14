// The Status reminder's reading and wording (laser-tender lib/allocationReminder.ts): per allocated person, the dockets whose Status
// is still empty, one week (by enquiry date) per run. laser-tender sent it hourly on WhatsApp through the notification queue on the
// office LAN (its lib/tenderQueue.ts, app/api/scheduler/allocation-reminder), which this app cannot reach: nothing here sends, counts
// runs or is scheduled (sendAllocationReminders and nextRun are not ported).
import type { Db } from "./sql.ts";

export interface PendingDocket { docket: string; week: string | null; weekLabel: string | null }

// laser-tender lib/allocationReminder.ts:11-25. Status and Allocated To are app-owned (SmartsheetTender); the enquiry date comes from `enquiry`, as on the list.
const PENDING_SQL = `
  WITH p AS (
    SELECT t."docketNumber" AS docket, t."allocatedTo" AS allocated,
           COALESCE(e.enquiry_date, CASE WHEN t."enquiryDate" ~ '^\\d{4}-\\d{2}-\\d{2}$' THEN t."enquiryDate"::date END) AS d
      FROM "SmartsheetTender" t
      LEFT JOIN enquiry e ON btrim(e.docket_no) = t."docketNumber"
     WHERE NULLIF(btrim(t.status), '') IS NULL
       AND NULLIF(btrim(t."allocatedTo"), '') IS NOT NULL
       AND t."docketNumber" IS NOT NULL
       AND e.deleted_at IS NULL)
  SELECT docket, allocated,
         to_char(date_trunc('week', d), 'YYYY-MM-DD') AS week,
         to_char(date_trunc('week', d), 'DD Mon YYYY') AS "weekLabel"
    FROM p`;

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

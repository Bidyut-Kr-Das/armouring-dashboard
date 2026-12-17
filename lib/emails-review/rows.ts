// Emails review (Puja, 17-Dec-26): pure rules that turn the mail triage sheet into table rows. No I/O here; lib/emails-review/data.ts reads the sheets.
import { isoDay, text } from "../flow/sources/util.ts";

export type ReviewMail = {
  id: string;
  date: string | null;
  daysOpen: number | null;
  due: string;
  mailType: string | null;
  from: string | null;
  subject: string | null;
  party: string | null;
  action: string | null;
  forwardedTo: string | null;
  awaited: string | null;
  status: string | null;
  mail: string | null;
  notes: string | null;
};
/** Days after which a mail type is reminded and escalated: the tracker's "Action Rules" tab, editable by Puja. */
export type RuleDays = Map<string, { remind: number; escalate: number }>;

const CLOSED = /^(done|closed|handled by other workflow)$/i;
export const isOpen = (m: Pick<ReviewMail, "status">) => !CLOSED.test(m.status ?? "");
export const isForwarded = (m: Pick<ReviewMail, "forwardedTo">) => m.forwardedTo !== null;
export const DUE = { escalate: "Escalate", remind: "Reminder due", wait: "In time", none: "Closed" } as const;

/** Cells by header name, so a moved column in the sheet does not shift the data. */
function reader(values: unknown[][]) {
  const head = (values[0] ?? []).map((h) => (text(h) ?? "").toLowerCase());
  return { rows: values.slice(1), get: (r: unknown[], name: string) => { const i = head.indexOf(name.toLowerCase()); return i < 0 ? null : text(r[i]); }, raw: (r: unknown[], name: string) => r[head.indexOf(name.toLowerCase())] };
}

export function parseRules(values: unknown[][]): RuleDays {
  const t = reader(values);
  const out: RuleDays = new Map();
  for (const r of t.rows) {
    const type = t.get(r, "Mail Type");
    const remind = Number(t.get(r, "Remind after (days)"));
    const escalate = Number(t.get(r, "Escalate after (days)"));
    if (type && escalate > 0) out.set(type.toLowerCase(), { remind: remind > 0 ? remind : escalate, escalate });
  }
  return out;
}

const DAY = 86_400_000;
const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY);
/** A type with no rule of its own follows the tracker's usual days (remind 1, escalate 2). */
const USUAL = { remind: 1, escalate: 2 };

/**
 * The tracker's Mail Log as rows. Days open and the due word are worked out here, not read: the rows n8n adds have
 * "0" and blanks in those columns, so the sheet never shows them as due.
 */
export function parseMailLog(values: unknown[][], rules: RuleDays, today: string): ReviewMail[] {
  const t = reader(values);
  const out: ReviewMail[] = [];
  for (const r of t.rows) {
    const id = t.get(r, "ID");
    if (!id) continue;
    const date = isoDay(t.raw(r, "Date"));
    const status = t.get(r, "Status");
    const mailType = t.get(r, "Mail Type");
    const open = isOpen({ status });
    const daysOpen = open && date ? Math.max(0, daysBetween(date, today)) : null;
    const rule = rules.get((mailType ?? "").toLowerCase()) ?? USUAL;
    const due = !open ? DUE.none : daysOpen === null ? DUE.wait : daysOpen >= rule.escalate ? DUE.escalate : daysOpen >= rule.remind ? DUE.remind : DUE.wait;
    out.push({
      id, date, daysOpen, due, mailType, status,
      from: t.get(r, "From"), subject: t.get(r, "Subject"), party: t.get(r, "Company / Client"), action: t.get(r, "Action Taken"),
      forwardedTo: t.get(r, "Forwarded To"), awaited: t.get(r, "Reply Awaited From"), mail: t.get(r, "Gmail Link"), notes: t.get(r, "Notes"),
    });
  }
  return out;
}

export type ReviewDocument = {
  id: string;
  date: string | null;
  company: string | null;
  docType: string | null;
  status: string | null;
  fileName: string | null;
  party: string | null;
  from: string | null;
  subject: string | null;
  docket: string | null;
  po: string | null;
  chain: string | null;
  duplicate: string | null;
  drive: string | null;
  mail: string | null;
};

/** The Mapping Guideline sheet's MAPPING tab: one row per mail attachment, every company. */
export function parseDocuments(values: unknown[][]): ReviewDocument[] {
  const t = reader(values);
  return t.rows.flatMap((r, i) => {
    const fileName = t.get(r, "File name");
    if (!fileName) return [];
    return [{
      id: String(i + 2), date: isoDay(dayPart(t.raw(r, "Mail date"))), company: t.get(r, "Company"), docType: t.get(r, "Document type"), status: t.get(r, "Status"), fileName,
      party: t.get(r, "Client / label"), from: t.get(r, "From"), subject: t.get(r, "Mail subject"), docket: t.get(r, "Docket no. (Sales Enquiry 3)"),
      po: t.get(r, "PO / LOA no."), chain: t.get(r, "Flow chain"), duplicate: t.get(r, "Duplicate check"), drive: t.get(r, "Drive link"), mail: t.get(r, "Mail link"),
    }];
  });
}
/** The sheet keeps this column as US text ("12/17/2026 8:44:33") in some rows and as a serial day in others. */
const dayPart = (v: unknown) => {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})\b/.exec(String(v ?? ""));
  return m ? `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}` : v;
};

export function reviewCounts(mails: ReviewMail[], today: string) {
  const open = mails.filter(isOpen);
  return {
    open: open.length,
    escalate: open.filter((m) => m.due === DUE.escalate).length,
    complaints: open.filter((m) => /complaint/i.test(m.mailType ?? "")).length,
    today: mails.filter((m) => m.date === today).length,
  };
}

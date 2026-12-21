// Legal (MD, 21-Dec-26): the words and rules of the legal desk. Pure: used by the pages, the actions, the tables and tests.
// General rules only: nothing about a party, a case or a date is ever written in code.
import { canWrite, type Grants } from "../access/pages.ts";

/** The page whose grant opens everything here (lib/access/pages.ts). */
export const LEGAL = "/legal";

export const CARD_STATUSES = ["To do", "Waiting for info", "Waiting for approval", "Done"] as const;
export type CardStatus = (typeof CARD_STATUSES)[number];
/** What the card form offers: Done is reached only by "Close with proof". */
export const OPEN_STATUSES = CARD_STATUSES.filter((s) => s !== "Done");
export const NOTE_KINDS = ["Suggestion", "Instruction"] as const;
export type NoteKind = (typeof NOTE_KINDS)[number];

export type LegalUser = { email?: string | null; name?: string | null; role?: string | null; pages?: Grants | null } | null | undefined;

/** Add and change cards, subjects, information, files and answers. */
export const mayEdit = (user: LegalUser) => canWrite(user, LEGAL);
/**
 * Approve or reject a card: the MD's own decision. A director (or the admin on his word) given Legal with change rights; a
 * developer opens every page of the app but never decides here.
 */
export const mayApprove = (user: LegalUser) => mayEdit(user) && (user?.role === "director" || user?.role === "admin");

/** Waits for the MD: suggested by the manager or by Legal, or set to wait for his approval. */
export const needsApproval = (c: { suggested: boolean; dropped?: boolean; status: string }) => !c.dropped && c.status !== "Done" && (c.suggested || c.status === "Waiting for approval");

/** Today in India, YYYY-MM-DD. */
export const today = (now = Date.now()) => new Date(now + 330 * 60_000).toISOString().slice(0, 10);
const plusDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** A real calendar day written YYYY-MM-DD. */
export const isDay = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;

export type InfoLine = { what: string; fromWhom: string | null };
/** The form's "what | from whom" lines. Blank lines and repeats are left out. */
export function infoLines(text: string): InfoLine[] {
  const out: InfoLine[] = [];
  for (const line of text.split("\n")) {
    const [what = "", ...rest] = line.split("|");
    const l = { what: what.trim(), fromWhom: rest.join("|").trim() || null };
    if (l.what && !out.some((o) => o.what === l.what && o.fromWhom === l.fromWhom)) out.push(l);
  }
  return out;
}
export const infoText = (list: readonly InfoLine[]) => list.map((i) => (i.fromWhom ? `${i.what} | ${i.fromWhom}` : i.what)).join("\n");

/** When a reminder should ring: 10:30 the day before the date, else tomorrow 10:30. */
export function reminderDay(due: string | null, on = today()): string {
  const before = due ? plusDays(due, -1) : "";
  return before > on ? before : plusDays(on, 1);
}

/**
 * Google Calendar's own "new event" page, filled in: 15 minutes, on the calendar of whoever is signed in, saved by them.
 * "Reminder:" so the MD's Meeting board lists it as a reminder. The title is the subject's name only: a calendar is seen by
 * others, so the card's words stay out of it.
 */
export function reminderLink(subject: string, due: string | null, url: string, on = today()): string {
  const day = reminderDay(due, on).replaceAll("-", "");
  const q = new URLSearchParams({ action: "TEMPLATE", text: `Reminder: Legal – ${subject}`, dates: `${day}T103000/${day}T104500`, ctz: "Asia/Kolkata", details: url });
  return `https://calendar.google.com/calendar/render?${q}`;
}

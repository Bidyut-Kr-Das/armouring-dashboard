// One-time import of the Drum Requirement sheet's "Drum Requisition for delivery" tab (guide 1A.1, 1A.3): the rows are
// not clean, so dates, locations and names are tidied, and anything doubtful is kept with a note for Nilanjana instead
// of being dropped or "fixed" silently. Pure.
import type { DpPlant } from "./settings.ts";

export type SheetReq = {
  reqNo: number; date: string | null; requester: string; plant: DpPlant; itemText: string; mcNo: string | null; qty: number; delivered: number;
  status: "PENDING" | "CLOSED" | null; approval: "APPROVED" | "CANCELLED" | null; remarks: string | null; notes: string[];
};

const cell = (v: unknown) => String(v ?? "").replace(/\s+/g, " ").trim();
const num = (v: unknown) => {
  const n = Number(cell(v).replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
};

/** "09/01/2026", "02.11.2026", "16-11-2026", "21.011.2026", "17-11-206" → "YYYY-MM-DD" (day first), with a note when it was repaired; null when unreadable ("1.1122026"). */
export function parseDate(v: unknown): { day: string | null; note: string | null } {
  const s = cell(v);
  if (!s) return { day: null, note: null };
  // "15.052026": the second separator left out.
  const glued = /^(\d{1,2})\s*[./-]\s*(\d{2})(\d{4})$/.exec(s);
  const m = glued ? [glued[0], glued[1], glued[2], glued[3]] : /^(\d{1,2})\s*[./-]\s*(\d{1,3})\s*[./-]\s*(\d{2,4})$/.exec(s);
  if (!m) return { day: null, note: `date "${s}" not readable` };
  const d = Number(m[1]);
  const mo = Number(m[2]);
  let y = Number(m[3]);
  let note: string | null = null;
  if (m[3].length === 2) y += 2000;
  else if (m[3].length === 3) {
    y = Number(`${m[3].slice(0, 2)}2${m[3].slice(2)}`); // "206" → 2026
    note = `date "${s}" read as year ${y}`;
  }
  if (m[2].length === 3) note = `date "${s}" read as month ${mo}`;
  if (glued) note = `date "${s}" read as ${String(d).padStart(2, "0")}.${String(mo).padStart(2, "0")}.${y}`;
  // A day the month does not have ("31.04.2026") is not a date: JavaScript would quietly read it as 1 May.
  if (!(d >= 1 && d <= 31 && mo >= 1 && mo <= 12 && y >= 2024 && y <= 2030) || new Date(Date.UTC(y, mo - 1, d)).getUTCDate() !== d) return { day: null, note: `date "${s}" not readable` };
  return { day: `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`, note };
}

/** POLYPARK, POLY PARK, Polly park → Poly Park; KHARAGPUR, KGP → Kharagpur; "pp-KHARAGPUR" is kept at Kharagpur with a note. */
export function parsePlant(v: unknown): { plant: DpPlant | null; note: string | null } {
  const s = cell(v).toUpperCase();
  const pp = /PO[LI]+Y\s*-?\s*PARK|^PP\b/.test(s);
  const kgp = /KHA?RA?G?PUR|KGP/.test(s);
  if (pp && kgp) return { plant: "kgp", note: `location "${cell(v)}" read as Kharagpur` };
  if (kgp) return { plant: "kgp", note: null };
  if (pp) return { plant: "dhulagori", note: null };
  return { plant: null, note: `location "${cell(v)}" not known` };
}

/** "RONY PACHAL " and "VIGGNA  SRIKANT RAO" → one spelling: trimmed, single spaces, upper case. */
export const normName = (v: unknown) => cell(v).toUpperCase();

/** A date cell as the Sheets API gives it unformatted: a serial number (46031 = 09-Jan-2026) or the text someone typed. */
export function sheetDay(v: unknown): { day: string | null; note: string | null } {
  const n = typeof v === "number" ? v : /^\d{5}$/.test(cell(v)) ? Number(cell(v)) : null;
  if (n !== null && n > 40000 && n < 60000) return { day: new Date(Date.UTC(1899, 11, 30) + Math.round(n) * 86_400_000).toISOString().slice(0, 10), note: null };
  return parseDate(v);
}

/** A row of the tab as it stands in the sheet: `row` is its row number there, `needBy` column J when it holds a real date. */
export type SheetRow = SheetReq & { row: number; needBy: string | null };

/**
 * Every row of the tab that has a requisition number, in the sheet's order (header on row 1; columns B date, C req no,
 * D requester, E MC no, F item, G qty, I location, J needed by, L delivered, O status, P remarks, Q approval). A number
 * used twice comes twice (289, 323, 387, 436 and 477 are: guide of 23-Dec-26, section 2).
 */
export function parseRows(rows: unknown[][]): SheetRow[] {
  const out: SheetRow[] = [];
  let lastDay: string | null = null;
  rows.slice(1).forEach((r, i) => {
    const reqNo = num(r[2]);
    if (!reqNo || !Number.isInteger(reqNo)) return;
    const notes: string[] = [];
    const date = sheetDay(r[1]);
    if (date.note) notes.push(date.note);
    // "12.10.2026" on a November requisition: a date far before the one above it is listed, not changed.
    if (date.day && lastDay && date.day < lastDay && (Date.parse(lastDay) - Date.parse(date.day)) / 86_400_000 > 20) notes.push(`date ${date.day} is before the requisition above (${lastDay})`);
    if (date.day) lastDay = date.day;
    const loc = parsePlant(r[8]);
    if (loc.note) notes.push(loc.note);
    const qty = num(r[6]);
    if (qty === null) notes.push(`quantity "${cell(r[6])}" not a number`);
    const delivered = num(r[11]) ?? 0;
    const st = cell(r[14]).toUpperCase();
    const status = st === "CLOSED" ? "CLOSED" : st === "PENDING" ? "PENDING" : null;
    const ap = cell(r[16]).toUpperCase();
    const approval = ap.startsWith("APPROV") ? "APPROVED" : ap.startsWith("CANCEL") ? "CANCELLED" : null;
    // #418 delivered 638 on 100 and still PENDING: likely booked against the wrong requisition. Listed for Nilanjana.
    if (qty !== null && delivered > qty + 1e-6 && status !== "CLOSED") notes.push(`delivered ${delivered} on ${qty} requested and not closed – check the requisition it was booked against`);
    // Column J is headed "BALANCE STOCK ENDING Date" but is used as the needed-by date; it also holds text such as
    // "330 CFT requirement". Only a real date is taken; the rest stays blank with a note.
    const j = cell(r[9]);
    const need = j ? sheetDay(r[9]) : { day: null, note: null };
    if (j && !need.day) notes.push(`needed-by "${j}" is not a date: left blank`);
    if (need.day && date.day && need.day < date.day) notes.push(`needed by ${need.day} is before the requisition's date ${date.day}: check it (the year, or day and month the wrong way round)`);
    out.push({
      row: i + 2, reqNo, date: date.day, requester: normName(r[3]) || "–", plant: loc.plant ?? "kgp", itemText: cell(r[5]) || "–", mcNo: cell(r[4]) || null,
      qty: qty ?? 0, delivered, status, approval, remarks: cell(r[15]) || null, notes, needBy: need.day,
    });
  });
  return out;
}

/** The one-time import's view of the tab: a number seen twice keeps the first (the cutover, lib/drum-purchase/cutover.ts, takes them all). */
export function parseRequisitions(rows: unknown[][]): { reqs: SheetReq[]; skipped: string[] } {
  const reqs: SheetReq[] = [];
  const skipped: string[] = [];
  const seen = new Set<number>();
  for (const r of parseRows(rows)) {
    if (seen.has(r.reqNo)) skipped.push(`Row ${r.row}: requisition #${r.reqNo} twice – first kept`);
    else {
      seen.add(r.reqNo);
      reqs.push(r);
    }
  }
  return { reqs, skipped };
}

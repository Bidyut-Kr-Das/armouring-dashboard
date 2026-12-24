// The messages of the drum PO delivery escalation (user, 22/23-Dec-26), sent by mail and WhatsApp through
// lib/escalation/send.ts: one to the person a late PO is escalated to, when someone clicks "Escalated to …" on Purchase >
// Packing material > Drum, and a reminder once a day to each person whose escalations are not confirmed yet, until they
// are confirmed or the GRN is done (GET /api/jobs/escalation-reminder, Vercel Cron). Pure, except sendPoReminders.
import type { Notice } from "../escalation/notify.ts";
import { dmy } from "./flag-mail.ts";

export type NoticeLine = { poNo: string; itemName: string; ordered: number; pending: number; due: string; daysOverdue: number };

/** The late PO lines are a tab of the order tracker (guide of 23-Dec-26). */
const PAGE = "/purchase/packing-material/drum?tab=late";
const SIGN = "Regards,\nBusinessflow Dashboard (automatic message)\nLaser Power & Infra Limited";
/** A WhatsApp message lists this many lines; the rest are on the page. */
const TEXT_LINES = 8;
const q = (n: number) => String(Math.round(n * 1000) / 1000);
const lineOf = (l: NoticeLine) => `${l.itemName}: ${q(l.pending)} of ${q(l.ordered)} not received, due ${dmy(l.due)} (${l.daysOverdue} days overdue)`;
const few = (lines: string[]) => (lines.length > TEXT_LINES ? [...lines.slice(0, TEXT_LINES), `and ${lines.length - TEXT_LINES} more on the dashboard`] : lines);

/** To the person one PO is escalated to, when it is escalated: `by` is who escalated it, `level` its level (1 = first). */
export function escalationNotice(to: string, by: string, level: number, lines: NoticeLine[], site: string): Notice {
  const { poNo } = lines[0];
  const worst = Math.max(...lines.map((l) => l.daysOverdue));
  const link = `${site}${PAGE}`;
  return {
    ref: `po-escalation-${poNo}-L${level}-${lines[0].due}`,
    subject: `Escalation: drum material PO ${poNo} not delivered, ${worst} days past its due date`,
    body: [
      `Dear ${to},`,
      `${by} has escalated this purchase order to you: the material has not come.`,
      `PO ${poNo}\n${lines.map((l) => `- ${lineOf(l)}`).join("\n")}`,
      `Please confirm that this has reached you: on the dashboard (${link}), or by telling ${by}.`,
      SIGN,
    ].join("\n\n"),
    text: [`*Escalation to you: drum material PO ${poNo} is not delivered*`, ...few(lines.map(lineOf)), `Escalated by ${by}.`, `Please confirm that this has reached you: ${link} , or tell ${by}.`].join("\n"),
  };
}

/** The daily reminder to one person: every PO line escalated to them at `level` and not confirmed yet. */
export function reminderNotice(to: string, level: number, today: string, lines: (NoticeLine & { escalatedOn: string })[], site: string): Notice {
  const pos = [...Map.groupBy(lines, (l) => l.poNo)];
  const n = pos.length;
  const link = `${site}${PAGE}`;
  const head = `${n} drum material ${n === 1 ? "PO" : "POs"} escalated to you ${n === 1 ? "is" : "are"} not confirmed`;
  return {
    ref: `po-reminder-${today}-L${level}`,
    subject: `Reminder: ${head}`,
    body: [
      `Dear ${to},`,
      `${n === 1 ? "This purchase order was" : "These purchase orders were"} escalated to you and ${n === 1 ? "is" : "are"} not confirmed yet. The material has still not come.`,
      pos.map(([poNo, ls]) => `PO ${poNo} (escalated ${dmy(ls[0].escalatedOn)})\n${ls.map((l) => `- ${lineOf(l)}`).join("\n")}`).join("\n\n"),
      `Please confirm that ${n === 1 ? "it has" : "they have"} reached you: on the dashboard (${link}), or by telling the purchase team.`,
      SIGN,
    ].join("\n\n"),
    text: [`*Reminder: ${head}*`, ...few(lines.map((l) => `PO ${l.poNo}, ${lineOf(l)}`)), `Please confirm: ${link} , or tell the purchase team.`].join("\n"),
  };
}

/**
 * Sends the day's reminders: one per level that has lines escalated and not confirmed, to that level's person. Once a
 * day per level (kept in dp_changes); a day counts only when something went, so a switched-off day sends when it is
 * switched on. `dryRun`: the reminders that would go, nothing sent or recorded.
 */
export async function sendPoReminders({ today, dryRun = false }: { today?: string; dryRun?: boolean } = {}) {
  const { dbFor } = await import("../db.ts");
  const { loadPoStates } = await import("./po.ts");
  const { notifyPerson, siteUrl } = await import("../escalation/send.ts");
  const { lines, levels, today: day } = await loadPoStates(today);
  const db = dbFor("kgp");
  const done = new Set((await db.dpChange.findMany({ where: { tbl: "po_reminder", field: "sent", key: { startsWith: `${day}|` } }, select: { key: true } })).map((r) => r.key));
  const open = lines.filter((l) => l.status === "Escalated, not confirmed" && l.level && l.record);
  const out: { to: string; level: number; pos: number; lines: number; result: string; notice?: Notice }[] = [];
  for (const [level, ls] of [...Map.groupBy(open, (l) => l.level!)].sort((a, b) => a[0] - b[0])) {
    const person = levels[level - 1];
    if (!person) continue; // the level was taken out of the matrix since
    const notice = reminderNotice(person.to, level, day, ls.map((l) => ({ ...l, escalatedOn: l.record!.escalatedAt.slice(0, 10) })), siteUrl());
    const row = { to: person.to, level, pos: new Set(ls.map((l) => l.poNo)).size, lines: ls.length };
    const key = `${day}|L${level}`;
    if (dryRun) out.push({ ...row, result: done.has(key) ? "already sent today" : "would be sent", notice });
    else if (done.has(key)) out.push({ ...row, result: "already sent today" });
    else {
      const r = await notifyPerson(person, notice);
      if (r.sent.length) await db.dpChange.create({ data: { by: "daily escalation reminder", tbl: "po_reminder", key, field: "sent", oldValue: null, newValue: `${row.pos} POs to ${person.to}: ${r.said}` } });
      out.push({ ...row, result: r.said });
    }
  }
  return out;
}

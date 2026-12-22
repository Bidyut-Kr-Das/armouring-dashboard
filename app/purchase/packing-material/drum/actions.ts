"use server";

// PO delivery escalation (MD brief, 22-Dec-26). The purchase person escalates a late PO himself and says so here; the
// person it went to (the level's sign-in emails in the drum purchase settings) confirms it reached them. One click
// covers every line of the PO that stands at that step. Every click is logged in dp_changes with who and when.
import { auth } from "@/auth";
import { canWrite } from "@/lib/access/pages";
import { viewOnly } from "@/lib/access/roles";
import { changed } from "@/lib/cached";
import { dbFor } from "@/lib/db";
import { loadPoStates } from "@/lib/drum-purchase/po";

const PAGE = "/purchase";
const db = () => dbFor("kgp");
const who = async () => {
  const user = (await auth())?.user;
  return user?.email && !viewOnly(user) ? { user, email: user.email } : null;
};
const log = (by: string, poNo: string, level: number, field: string, value: string) => db().dpChange.create({ data: { by, tbl: "po_escalation", key: `${poNo}|L${level}`, field, oldValue: null, newValue: value } });

/** "I have escalated this PO to <level>": for every line of the PO that is to be escalated to that level today. */
export async function markEscalated(poNo: string, level: number): Promise<string | null> {
  const me = await who();
  if (!me || !canWrite(me.user, PAGE)) return "Only people who can change the Purchase page can mark an escalation.";
  const lines = (await loadPoStates()).lines.filter((l) => l.poNo === String(poNo) && l.level === Number(level) && l.status === "To escalate");
  if (!lines.length) return "Nothing to escalate on this PO now: its lines have moved on. Reload the page.";
  const to = lines[0].to!;
  await db().dpPoEscalation.createMany({ data: lines.map((l) => ({ poNo: l.poNo, itemCode: l.itemCode, due: new Date(`${l.due}T00:00:00Z`), level: l.level!, escalatedTo: to, escalatedBy: me.email })), skipDuplicates: true });
  await log(me.email, lines[0].poNo, lines[0].level!, "escalated", `to ${to}: ${lines.length} line(s), ${lines[0].daysOverdue} day(s) overdue`);
  changed();
  return null;
}

/** "Escalation received", by the person it went to: for every line of the PO escalated to that level and not confirmed yet. */
export async function confirmEscalation(poNo: string, level: number, remark: string): Promise<string | null> {
  const me = await who();
  if (!me) return "Sign in to confirm an escalation.";
  const { lines, settings } = await loadPoStates();
  const lvl = settings.escalation[Number(level) - 1];
  if (!lvl || !lvl.emails.some((e) => e.toLowerCase() === me.email.toLowerCase())) return `Only ${lvl?.to ?? "the person it was escalated to"} can confirm this escalation.`;
  const open = lines.filter((l) => l.poNo === String(poNo) && l.level === Number(level) && l.status === "Escalated, not confirmed");
  if (!open.length) return "Nothing to confirm on this PO now. Reload the page.";
  const note = String(remark ?? "").trim().slice(0, 300) || null;
  await db().dpPoEscalation.updateMany({
    where: { poNo: open[0].poNo, level: Number(level), confirmedAt: null, OR: open.map((l) => ({ itemCode: l.itemCode, due: new Date(`${l.due}T00:00:00Z`) })) },
    data: { confirmedBy: me.email, confirmedAt: new Date(), remark: note },
  });
  await log(me.email, open[0].poNo, Number(level), "confirmed", `${open.length} line(s)${note ? ` – ${note}` : ""}`);
  changed();
  return null;
}

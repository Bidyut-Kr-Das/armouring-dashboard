"use server";

// PO delivery escalation (MD brief, 22-Dec-26). Whoever can change the Purchase page (the purchase person; a senior who
// signs in can do the same) says here that a late PO was escalated, then that it reached the person it went to, and types
// the remark on a PO's item at any stage (user, 22-Dec-26). One click covers every line of the PO that stands at that
// step. Who clicked and when is what the table shows; every click and remark is logged in dp_changes.
import { auth } from "@/auth";
import { canWrite } from "@/lib/access/pages";
import { viewOnly } from "@/lib/access/roles";
import { changed } from "@/lib/cached";
import { dbFor } from "@/lib/db";
import { loadPoStates, remarkKey } from "@/lib/drum-purchase/po";
import { escalationNotice } from "@/lib/drum-purchase/po-notify";
import { notifyPerson, siteUrl } from "@/lib/escalation/send";

const PAGE = "/purchase";
const REFUSED = "Only people who can change the Purchase page can do this.";
const db = () => dbFor("kgp");
const signedIn = async () => {
  const user = (await auth())?.user;
  return user?.email && !viewOnly(user) && canWrite(user, PAGE) ? { email: user.email, name: user.name?.trim() || user.email } : null;
};
const who = async () => (await signedIn())?.email ?? null;
const log = (by: string, key: string, field: string, oldValue: string | null, newValue: string | null) => db().dpChange.create({ data: { by, tbl: "po_escalation", key, field, oldValue, newValue } });
const date = (d: string) => new Date(`${d}T00:00:00Z`);

/**
 * "Escalated to <level>": for every line of the PO that is to be escalated to that level today. The click is recorded
 * first; then that level's person is told by mail and WhatsApp (lib/escalation/notify.ts: as the switch on Masters >
 * Escalation matrix allows), with the person who clicked copied on the mail. What went is kept on the record.
 */
export async function markEscalated(poNo: string, level: number): Promise<string | null> {
  const me = await signedIn();
  if (!me) return REFUSED;
  const { lines: all, levels } = await loadPoStates();
  const lines = all.filter((l) => l.poNo === String(poNo) && l.level === Number(level) && l.status === "To escalate");
  if (!lines.length) return "Nothing to escalate on this PO now: its lines have moved on. Reload the page.";
  const to = lines[0].to!;
  const rows = lines.map((l) => ({ poNo: l.poNo, itemCode: l.itemCode, due: date(l.due), level: l.level! }));
  await db().dpPoEscalation.createMany({ data: rows.map((r) => ({ ...r, escalatedTo: to, escalatedBy: me.email })), skipDuplicates: true });
  const person = levels[Number(level) - 1];
  const told = person ? await notifyPerson(person, escalationNotice(to, me.name, Number(level), lines, siteUrl()), me.email) : { said: "Not sent: this level is no longer in the escalation matrix" };
  await db().dpPoEscalation.updateMany({ where: { OR: rows }, data: { notice: told.said } });
  await log(me.email, `${lines[0].poNo}|L${lines[0].level}`, "escalated", null, `to ${to}: ${lines.length} line(s), ${lines[0].daysOverdue} day(s) overdue. ${told.said}`);
  changed();
  return null;
}

/** "<level> confirmed": the escalation reached that person, for every line of the PO escalated to that level and not confirmed yet. */
export async function confirmEscalation(poNo: string, level: number): Promise<string | null> {
  const me = await who();
  if (!me) return REFUSED;
  const open = (await loadPoStates()).lines.filter((l) => l.poNo === String(poNo) && l.level === Number(level) && l.status === "Escalated, not confirmed");
  if (!open.length) return "Nothing to confirm on this PO now. Reload the page.";
  await db().dpPoEscalation.updateMany({
    where: { poNo: open[0].poNo, level: Number(level), confirmedAt: null, OR: open.map((l) => ({ itemCode: l.itemCode, due: date(l.due) })) },
    data: { confirmedBy: me, confirmedAt: new Date() },
  });
  await log(me, `${open[0].poNo}|L${level}`, "confirmed", null, `${open[0].to}: ${open.length} line(s)`);
  changed();
  return null;
}

/** The Remark cell (the table's EditSpec): `id` is the row's PO no.|item code; an empty text takes the remark away. */
export async function saveRemark(id: string, column: string, value: string): Promise<string | null> {
  const me = await who();
  if (!me) return REFUSED;
  if (column !== "remark") return "This column cannot be changed.";
  const line = (await loadPoStates()).lines.find((l) => remarkKey(l) === String(id));
  if (!line) return "This PO line is no longer in the list. Reload the page.";
  const text = String(value ?? "").trim();
  if (text.length > 500) return "A remark can be 500 characters at most.";
  const key = { poNo_itemCode: { poNo: line.poNo, itemCode: line.itemCode } };
  if (text) await db().dpPoRemark.upsert({ where: key, create: { poNo: line.poNo, itemCode: line.itemCode, remark: text, updatedBy: me }, update: { remark: text, updatedBy: me } });
  else await db().dpPoRemark.deleteMany({ where: { poNo: line.poNo, itemCode: line.itemCode } });
  await log(me, remarkKey(line), "remark", line.remark, text || null);
  changed();
  return null;
}

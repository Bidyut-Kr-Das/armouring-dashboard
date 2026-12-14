"use server";

// Distribution Projects actions (guide sections 5 and 6, phase P1; MD mail 14-Dec-26). The website writes only the
// follow-up: a bill's owner, its stage with a log entry, and the next date – never a source figure (ground rule 3).
// Every change goes to dist_change with who, when, old and new value (ground rule 4).
import { auth } from "@/auth";
import { can, rolesWith } from "@/lib/access/roles";
import { changed } from "@/lib/cached";
import { db } from "@/lib/db";
import { billDetail } from "@/lib/dist/data";
import { mayFollow, type ContactForm } from "@/lib/dist/followup";
import { REMINDER_SETTING } from "@/lib/dist/reminder";
import { changeRule, FLAG_ACTS, flagAct, runFlags, type FlagAct, type RulePatch } from "@/lib/dist/rules";
import { assignProject, logContact, setHod, setOwner } from "@/lib/dist/store";

async function me() {
  const user = (await auth())?.user;
  return user?.id && can(user, "view.dist") ? { user, id: user.id, who: user.email ?? user.name ?? user.id } : null;
}
const text = (v: unknown) => String(v ?? "");

/** Log a contact on a bill; with it the stage may move one step (any step for the MD) and the next date is set. */
export async function addContact(billNo: string, f: ContactForm): Promise<string | null> {
  const m = await me();
  if (!m) return "Sign in to update a bill.";
  const bill = await billDetail(db, text(billNo));
  if (!bill) return "No such bill.";
  const md = can(m.user, "approve");
  if (!mayFollow({ id: m.id, md, follow: can(m.user, "edit.distFollowup") }, bill)) return "Only this bill's follow-up owner, the project's HOD or the MD can update it.";
  const form: ContactForm = { contactPerson: text(f?.contactPerson), mode: text(f?.mode), note: text(f?.note), stageTo: text(f?.stageTo), nextAction: text(f?.nextAction), nextDate: text(f?.nextDate) };
  const why = await logContact(db, { billNo: bill.billNo, userId: m.id, who: m.who, md, f: form });
  if (!why) changed();
  return why;
}

/** The users a bill can be given to: those who may follow up bills. */
async function owner(id: string) {
  const u = await db.user.findUnique({ where: { id }, select: { id: true, role: true } });
  return u && rolesWith("edit.distFollowup").includes(u.role) ? u.id : null;
}

/** Set or clear ("") a bill's follow-up owner: directors and the MD. */
export async function changeOwner(billNo: string, ownerUserId: string): Promise<string | null> {
  const m = await me();
  if (!m || !can(m.user, "edit.distOwner")) return "Only the directors and the MD can change a bill's owner.";
  const to = text(ownerUserId) ? await owner(text(ownerUserId)) : null;
  if (text(ownerUserId) && !to) return "Choose a user who may follow up bills (role Projects).";
  const why = await setOwner(db, { billNo: text(billNo), ownerUserId: to, who: m.who });
  if (!why) changed();
  return why;
}

/** Set or clear ("") a project's HOD: directors and the MD (the same right as a bill's owner). */
export async function changeHod(projectId: string, hodUserId: string): Promise<string | null> {
  const m = await me();
  if (!m || !can(m.user, "edit.distOwner")) return "Only the directors and the MD can set a project's HOD.";
  const to = text(hodUserId) ? await owner(text(hodUserId)) : null;
  if (text(hodUserId) && !to) return "Choose a user who may follow up bills (role Projects).";
  const why = await setHod(db, { projectId: text(projectId), hodUserId: to, who: m.who });
  if (!why) changed();
  return why;
}

/** Give every open bill of a project that has no owner to one owner. Answers with what was done. */
export async function assignProjectBills(projectId: string, ownerUserId: string): Promise<{ error: string | null; done?: string }> {
  const m = await me();
  if (!m || !can(m.user, "edit.distOwner")) return { error: "Only the directors and the MD can assign bills." };
  const to = await owner(text(ownerUserId));
  if (!to || !text(projectId)) return { error: "Choose the project and a user who may follow up bills (role Projects)." };
  const n = await assignProject(db, { projectId: text(projectId), ownerUserId: to, who: m.who });
  changed();
  return { error: null, done: n ? `${n} open ${n === 1 ? "bill" : "bills"} assigned.` : "No open bill without an owner in this project." };
}

// ── Rules and flags (phase P2) ──

/** Check the running rules now and bring the flags in line: the MD (the scheduled job does the same after a data load). */
export async function checkFlagsNow(): Promise<{ error: string | null; done?: string }> {
  const m = await me();
  if (!m || !can(m.user, "approve")) return { error: "Only the MD can run the rule check from here." };
  const r = await runFlags(db);
  changed();
  return { error: null, done: `${r.rules} rules checked: ${r.raised} new ${r.raised === 1 ? "flag" : "flags"}, ${r.closed} closed, ${r.failing} failing in all.` };
}

/** The MD changes a rule (status, days, wording, on fail): stored as a new version, logged. */
export async function saveRule(code: string, patch: RulePatch): Promise<string | null> {
  const m = await me();
  if (!m || !can(m.user, "approve")) return "Only the MD can change a rule.";
  const why = await changeRule(db, { code: text(code), who: m.who, patch: { status: text(patch?.status), days: text(patch?.days), rule: text(patch?.rule), onFail: text(patch?.onFail) } });
  if (!why) changed();
  return why;
}

/** On one flag: audit writes a remark; the MD waives it or takes the waiver back (guide section 6). */
export async function actOnFlag(id: number, act: FlagAct, note: string): Promise<string | null> {
  const m = await me();
  if (!m || !FLAG_ACTS.includes(act)) return "Sign in to update a flag.";
  if (!can(m.user, act === "remark" ? "edit.distAudit" : "approve")) return act === "remark" ? "Only audit can write an audit remark." : "Only the MD can waive a flag or take a waiver back.";
  const why = await flagAct(db, { id: Number(id), act, text: text(note), who: m.who });
  if (!why) changed();
  return why;
}

/** Switch the owners' daily reminder mail on or off (the admin's settings right). Off until switched on here; logged. */
export async function setReminder(enabled: boolean): Promise<string | null> {
  const m = await me();
  if (!m || !can(m.user, "edit.settings")) return "Only the admin can switch the daily reminder.";
  const value = { enabled: enabled === true };
  const old = await db.setting.findUnique({ where: { key: REMINDER_SETTING } });
  await db.$transaction([
    db.setting.upsert({ where: { key: REMINDER_SETTING }, create: { key: REMINDER_SETTING, value, description: "Distribution Projects: daily mail to bill owners of their bills due for follow-up", updatedBy: m.who }, update: { value, updatedBy: m.who } }),
    db.distChange.create({ data: { by: m.who, tbl: "setting", key: REMINDER_SETTING, field: "enabled", oldValue: old ? JSON.stringify(old.value) : null, newValue: JSON.stringify(value) } }),
  ]);
  changed();
  return null;
}

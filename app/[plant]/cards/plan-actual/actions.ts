"use server";

import { revalidatePath } from "next/cache";
import { logUsage } from "@/lib/access/usage-log";
import { cardEditUser } from "@/lib/cards/edit-guard";
import { accessRow, isPvaHead, pvaMachinesFor } from "@/lib/cards/parts/access";
import { hasMachine, lockAt, OTHER, type Shift } from "@/lib/cards/pva/logic";
import { loadRange, reopensFor, rulesNow } from "@/lib/cards/pva/load";
import { db } from "@/lib/db";
import { actionPlant } from "@/lib/plant-request";

export type ReasonInput = { day: string; shift: Shift; machine: string; prodOrder: string; stage: string; reason: string; remark: string };

const isDay = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d);

/** Entry for a date · shift · machine is open: no limit set, before the limit, or reopened until later. */
async function isOpen(plant: Awaited<ReturnType<typeof actionPlant>>, day: string, shift: Shift, machine: string, limit: Date | null) {
  if (!limit || Date.now() <= limit.getTime()) return true;
  const re = await reopensFor(plant, day);
  return re.some((r) => r.shift === shift && (r.machine === "*" || r.machine === machine) && r.until.getTime() > Date.now());
}

/** A shift supervisor saves the reason (and remark) for one Short / Not run / Not in plan line. User and time are stored. */
export async function saveReason(f: ReasonInput): Promise<string | null> {
  const user = await cardEditUser("Sign in with your own email ID.");
  if (typeof user === "string") return user; // signed out, or the view-only "cards" role
  if (!user.email) return "Sign in with your own email ID.";
  const plant = await actionPlant();
  if (!isDay(f.day) || (f.shift !== "D" && f.shift !== "N")) return "Pick the date and shift.";
  const machines = pvaMachinesFor(user, await accessRow(db, user.email));
  if (!hasMachine(machines, f.machine)) return `${f.machine} is not one of your machines.`;
  const rules = await rulesNow(plant);
  if (!rules.reasons.includes(f.reason)) return "Pick a reason from the list.";
  const remark = f.remark.trim().slice(0, 300);
  if (f.reason === OTHER && !remark) return "Write a remark for “Other”.";
  const [d] = await loadRange(plant, f.day, f.day, rules);
  const row = d.rows.find((r) => r.machine === f.machine && r.prodOrder === f.prodOrder && r.stage === f.stage);
  if (!row?.needs) return "This line needs no reason (the actual is not in yet, or the plan was met).";
  if (!(await isOpen(plant, f.day, f.shift, f.machine, lockAt(f.day, f.shift, rules)))) return "Entry for this shift is locked. The section head or MD can reopen it.";
  const by = user.email;
  const line = { plant, day: f.day, machine: f.machine, prodOrder: f.prodOrder, stage: f.stage };
  await db.pvaReason.upsert({
    where: { plant_day_machine_prodOrder_stage: line },
    create: { ...line, shift: f.shift, reason: f.reason, remark, enteredBy: by },
    update: { shift: f.shift, reason: f.reason, remark, enteredBy: by, enteredAt: new Date() },
  });
  await logUsage(user, { kind: "edit", screen: "/cards/plan-actual", what: `PvA ${f.day} ${f.machine} ${f.prodOrder} ${f.stage}`, field: "reason", new: { reason: f.reason, remark } });
  revalidatePath("/[plant]/cards/plan-actual", "page");
  return null;
}

/** A section head or the MD reopens entry for a date · shift (one machine or "*") after the limit, for `hours`. Logged. */
export async function reopenEntry(f: { day: string; shift: Shift; machine: string; hours: number; note: string }): Promise<string | null> {
  const user = await cardEditUser("Sign in with your own email ID.");
  if (typeof user === "string") return user; // signed out, or the view-only "cards" role
  if (!user.email) return "Sign in with your own email ID.";
  const plant = await actionPlant();
  if (!isPvaHead(pvaMachinesFor(user, await accessRow(db, user.email)))) return "Only a section head or the MD can reopen entry.";
  if (!isDay(f.day) || (f.shift !== "D" && f.shift !== "N")) return "Pick the date and shift.";
  const hours = Math.min(48, Math.max(1, Math.round(Number(f.hours) || 0)));
  await db.pvaReopen.create({ data: { plant, day: f.day, shift: f.shift, machine: f.machine || "*", until: new Date(Date.now() + hours * 3_600_000), by: user.email, note: f.note.trim().slice(0, 200) } });
  await logUsage(user, { kind: "edit", screen: "/cards/plan-actual", what: `PvA reopen ${f.day} ${f.shift} ${f.machine || "*"}`, field: "reopen", new: { hours } });
  revalidatePath("/[plant]/cards/plan-actual", "page");
  return null;
}

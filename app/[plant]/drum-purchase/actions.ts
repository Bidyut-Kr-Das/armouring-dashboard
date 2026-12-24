"use server";

// Drum purchase actions (guide 6.2, phase 2). Every change is logged in dp_changes with who and when (section 8).
// Approval: Sanjay or Sambhu for now (Puja 12-Dec-26), named by email in the settings, or anyone with the MD's
// "approve" right. Indents are raised by the system from the plan (Puja 12-Dec-26: lib/drum-purchase/auto.ts), and by the
// factory by hand with a reason (guide of 23-Dec-26: the sheet still gets manual ones); both wait for approval.
// Plan-backed ones need one click, one above the plan needs a reason.
import { auth } from "@/auth";
import { can, viewOnly } from "@/lib/access/roles";
import { changed } from "@/lib/cached";
import { dbFor } from "@/lib/db";
import { backedOver, BOARD_KINDS, dpSettings, loadBoards } from "@/lib/drum-purchase/data";
import { AUTO_SOURCE } from "@/lib/drum-purchase/auto";
import { DP_SETTINGS, withDefaults, type DpPlant } from "@/lib/drum-purchase/settings";
import { canWrite } from "@/lib/access/pages";
import * as W from "@/lib/drum-purchase/orders-write";
import { loadOrderState } from "@/lib/drum-purchase/receipts";

const db = () => dbFor("kgp");
const who = async () => {
  const user = (await auth())?.user;
  return user ? { user, email: user.email ?? user.name ?? "signed-in user" } : null;
};
const log = (by: string, tbl: string, key: string, field: string, oldValue: unknown, newValue: unknown) =>
  db().dpChange.create({ data: { by, tbl, key, field, oldValue: oldValue == null ? null : String(oldValue), newValue: newValue == null ? null : String(newValue) } });

async function mayApprove() {
  const me = await who();
  // A view-only login ("cards", "capgoods") never approves, even if its address were put on the approvers list.
  if (!me || viewOnly(me.user)) return null;
  const s = await dpSettings();
  return can(me.user, "approve") || s.approvers.map((a) => a.toLowerCase()).includes(me.email.toLowerCase()) ? me : null;
}

/** Approve or cancel an open requisition. An extra one (above the current plan) needs a reason to be approved. */
export async function decideRequisition(reqNo: number, decision: "APPROVED" | "CANCELLED", reason: string): Promise<string | null> {
  const me = await mayApprove();
  if (!me) return "Only the approvers (Sanjay, Sambhu) or the MD can approve.";
  const r = await db().dpRequisition.findUnique({ where: { reqNo: Number(reqNo) } });
  if (!r) return "No such requisition.";
  if (r.status === "CLOSED") return "This requisition is closed.";
  // Once any of it is ordered the vendor is working on it: the order is cancelled first (Purchase > Drum order tracker).
  const onOrder = decision === "CANCELLED" ? ((await loadOrderState()).ordered.get(r.reqNo)?.ordered ?? 0) : 0;
  if (onOrder > 0) return `Requisition ${r.reqNo} has ${onOrder} on order: cancel the order first (Purchase, Drum order tracker).`;
  const backed = r.source === AUTO_SOURCE || (backedOver(await loadBoards(r.plant as DpPlant)).get(r.reqNo) ?? false);
  const why = String(reason ?? "").trim();
  // The reason the factory gave when raising it counts.
  if (decision === "APPROVED" && !backed && !why && !r.reason) return "This requisition is above the current plan: give a reason to approve it.";
  await db().dpRequisition.update({ where: { reqNo: r.reqNo }, data: { approval: decision, approvedBy: me.email, approvedAt: new Date(), planBacked: backed, reason: why || r.reason, status: r.status ?? (decision === "APPROVED" ? "PENDING" : null) } });
  await log(me.email, "requisition", String(r.reqNo), "approval", r.approval, `${decision}${why ? ` – ${why}` : ""}`);
  changed();
  return null;
}

/** A requisition raised by hand: anyone who can change the Drum purchase page, with a reason. It waits for approval. */
export async function raiseRequisition(f: W.RaiseForm): Promise<string | null> {
  const me = await who();
  if (!me || viewOnly(me.user) || !canWrite(me.user, "/drum-purchase")) return "Only people who can change the Drum purchase page can raise a requisition.";
  const why = await W.raiseRequisition({ email: me.email, name: me.user.name?.trim() || me.email }, f);
  if (!why) changed();
  return why;
}

/** Who keeps the vendor master: the purchase team (whoever can change the Purchase page), the approvers and settings editors. */
async function masterEditor() {
  const me = await who();
  if (!me || viewOnly(me.user)) return null;
  return can(me.user, "edit.settings") || canWrite(me.user, "/purchase") || (await mayApprove()) ? me : null;
}
const MASTER_ONLY = "Only the purchase team, the approvers or settings editors can change the master.";

export type VendorForm = { name: string; supplierCode: string; phone: string; email: string };

/** A vendor's details for the order messages: the ERP supplier code (on the PO request), phone and mail. */
export async function saveVendor(f: VendorForm): Promise<string | null> {
  const me = await masterEditor();
  if (!me) return MASTER_ONLY;
  const name = String(f.name ?? "").trim();
  if (!name) return "Give the vendor's name.";
  const t = (v: string, max: number) => String(v ?? "").trim().slice(0, max) || null;
  const data = { supplierCode: t(f.supplierCode, 40), phone: t(f.phone, 40), email: t(f.email, 120) };
  if (data.email && !/^\S+@\S+\.\S+$/.test(data.email)) return "The mail address is not one.";
  const was = await db().dpVendor.findUnique({ where: { name } });
  await db().dpVendor.upsert({ where: { name }, create: { name, ...data }, update: data });
  await log(me.email, "vendor", name, was ? "changed" : "added", was ? JSON.stringify({ supplierCode: was.supplierCode, phone: was.phone, email: was.email }) : null, JSON.stringify(data));
  changed();
  return null;
}

export type RateForm = { vendor: string; itemCode: string; plant: string; rate: string; asOf: string };

/** A vendor's rate of an item at a plant, typed by the person who knows it (so it is confirmed by them): the last rate of the order form. */
export async function saveVendorRate(f: RateForm): Promise<string | null> {
  const me = await masterEditor();
  if (!me) return MASTER_ONLY;
  const plant = f.plant === "dhulagori" ? "dhulagori" : f.plant === "kgp" ? "kgp" : null;
  const rate = Number(f.rate);
  if (!plant || !(Number.isFinite(rate) && rate > 0)) return "Give the plant and a rate above 0.";
  if (f.asOf && Number.isNaN(Date.parse(f.asOf))) return "The date is not a date.";
  const [vendor, item] = await Promise.all([db().dpVendor.findUnique({ where: { name: String(f.vendor ?? "").trim() } }), db().dpItem.findUnique({ where: { code: String(f.itemCode ?? "").trim() } })]);
  if (!vendor || !item) return "Pick the vendor and the item from the lists.";
  const r = await db().dpVendorRate.create({ data: { vendor: vendor.name, itemCode: item.code, plant, rate, asOf: f.asOf ? new Date(`${f.asOf}T00:00:00Z`) : new Date(), source: "typed in", confirmedBy: me.email } });
  await log(me.email, "vendor_rate", String(r.id), "added", null, `${vendor.name} ${item.code} ${plant}: ${rate}`);
  changed();
  return null;
}

/** "Confirm" on an imported rate: from then on it is used as a last rate. */
export async function confirmVendorRate(id: number): Promise<string | null> {
  const me = await masterEditor();
  if (!me) return MASTER_ONLY;
  const r = await db().dpVendorRate.findUnique({ where: { id: Number(id) } });
  if (!r) return "This rate is no longer there. Reload the page.";
  if (r.confirmedBy) return "This rate is already confirmed.";
  await db().dpVendorRate.update({ where: { id: r.id }, data: { confirmedBy: me.email } });
  await log(me.email, "vendor_rate", String(r.id), "confirmed", null, `${r.vendor} ${r.itemCode} ${r.plant}: ${r.rate}`);
  changed();
  return null;
}

export type RuleForm = { vendor: string; itemGroup: string; plant: string; priority: string; speed: string; leadDays: string; perQty: string; capPerDay: string; moq: string; moqUnit: string; note: string };

/** Add or change one row of the vendor / delivery-time master (Puja 12-Dec-26: per supplier and item, per plant). */
export async function saveVendorRule(f: RuleForm): Promise<string | null> {
  const me = await masterEditor(); // the purchase person keeps the vendors (guide of 23-Dec-26)
  if (!me) return MASTER_ONLY;
  const vendor = String(f.vendor ?? "").trim();
  const itemGroup = String(f.itemGroup ?? "").trim();
  const plant = f.plant === "dhulagori" ? "dhulagori" : f.plant === "kgp" ? "kgp" : null;
  if (!vendor || !itemGroup || !plant) return "Give the vendor, the item and the plant.";
  const n = (v: string) => (String(v ?? "").trim() === "" ? null : Number(v));
  const nums = { leadDays: n(f.leadDays), perQty: n(f.perQty), capPerDay: n(f.capPerDay), moq: n(f.moq), priority: n(f.priority) ?? 1 };
  if (Object.values(nums).some((x) => x !== null && !(Number.isFinite(x) && x >= 0))) return "Numbers must be 0 or more.";
  const data = { ...nums, speed: f.speed === "fast" || f.speed === "slow" ? f.speed : null, moqUnit: String(f.moqUnit ?? "").trim() || null, note: String(f.note ?? "").trim() || null, updatedBy: me.email };
  const was = await db().dpVendorRule.findUnique({ where: { vendor_itemGroup_plant: { vendor, itemGroup, plant } } });
  await db().dpVendor.upsert({ where: { name: vendor }, create: { name: vendor }, update: {} });
  await db().dpVendorRule.upsert({ where: { vendor_itemGroup_plant: { vendor, itemGroup, plant } }, create: { vendor, itemGroup, plant, ...data }, update: data });
  await log(me.email, "vendor_rule", `${vendor}|${itemGroup}|${plant}`, was ? "changed" : "added", was ? JSON.stringify({ leadDays: was.leadDays, perQty: was.perQty, moq: was.moq }) : null, JSON.stringify(nums));
  changed();
  return null;
}

/** `indentFlange`, `indentInner`, `indentRods`: "1" when the system raises indents for that material. */
export type SettingsForm = {
  readyByCableDays: string; readyByRaccoonDays: string; battenCftPerDay: string; assemblyKgp: string; assemblyPp: string; receiveDays: string; flangeDays: string; flangePerQty: string; graceDays: string; approvers: string;
  cftTol: string; cftTolPct: string; indentFlange: string; indentInner: string; indentRods: string; dailyListTo: string;
};

const emails = (v: string) => [...new Set(String(v ?? "").split(/[,;\s]+/).map((a) => a.trim().toLowerCase()).filter((a) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(a)))];

/**
 * The drum purchase settings (ready-by days, batten fitting, assembly days, default delivery time, grace, approvers, the
 * closing tolerance of CFT items, the materials the system raises indents for, who gets the daily list).
 */
export async function saveSettings(f: SettingsForm): Promise<string | null> {
  const me = await who();
  if (!me || !can(me.user, "edit.settings")) return "Only settings editors can change these.";
  const n = (v: string) => Number(v);
  const vals = [f.readyByCableDays, f.readyByRaccoonDays, f.battenCftPerDay, f.assemblyKgp, f.assemblyPp, f.receiveDays, f.flangeDays, f.graceDays, f.cftTol, f.cftTolPct].map(n);
  if (n(f.cftTolPct) > 100) return "The closing tolerance cannot be more than 100 %.";
  if (vals.some((x) => !(Number.isFinite(x) && x >= 0)) || n(f.battenCftPerDay) <= 0) return "Every value must be a number of 0 or more (CFT per day above 0).";
  const old = await dpSettings();
  const next = withDefaults({
    ...old, readyByCableDays: n(f.readyByCableDays), readyByRaccoonDays: n(f.readyByRaccoonDays), battenCftPerDay: n(f.battenCftPerDay), receiveDays: n(f.receiveDays), graceDays: n(f.graceDays),
    assemblyDays: { kgp: n(f.assemblyKgp), dhulagori: n(f.assemblyPp) },
    defaultLead: { ...old.defaultLead, flange: { days: n(f.flangeDays), perQty: String(f.flangePerQty ?? "").trim() ? n(f.flangePerQty) : null } },
    approvers: String(f.approvers ?? "").split(/[,\s]+/).map((a) => a.trim()).filter((a) => a.includes("@")),
    cftTol: n(f.cftTol), cftTolPct: n(f.cftTolPct), dailyListTo: emails(f.dailyListTo),
    // The board's kinds, so a board is on or off as a whole (lib/drum-purchase/auto.ts raises a board only when all its kinds are on).
    autoIndentKinds: [...(f.indentFlange ? BOARD_KINDS.flange : []), ...(f.indentInner ? BOARD_KINDS.inner : []), ...(f.indentRods ? BOARD_KINDS.rods : [])],
  });
  await db().setting.upsert({ where: { key: DP_SETTINGS }, create: { key: DP_SETTINGS, value: next, updatedBy: me.email }, update: { value: next, updatedBy: me.email } });
  await log(me.email, "settings", DP_SETTINGS, "changed", JSON.stringify(old), JSON.stringify(next));
  changed();
  return null;
}

// Drum purchase settings (guide 5A.3, 5B.3; Puja 12-Dec-26): rules kept as values, not code.
import type { PlantId } from "../plants.ts";

export const DP_SETTINGS = "dp_settings";
export type DpPlant = Extract<PlantId, "kgp" | "dhulagori">;
export const DP_PLANTS: readonly DpPlant[] = ["kgp", "dhulagori"];
export const PLANT_NAME: Record<DpPlant, string> = { kgp: "Kharagpur", dhulagori: "Poly Park" };
/**
 * The vendor of an opening order whose vendor the sheet did not say (cutover, guide of 23-Dec-26, section 8): filled in
 * on the order tracker. Here, not in orders.ts: the page's client part reads it, and this file imports nothing of the server.
 */
export const TO_FILL = "To fill";

export type DpSettings = {
  /** Drum ready-by: days before the outer sheath date (cable) and before the run date (ACSR Raccoon). */
  readyByCableDays: number;
  readyByRaccoonDays: number;
  /** Outer batten fitting: 1 day per this many CFT, rounded up. */
  battenCftPerDay: number;
  /** Drum assembly days (A) per plant: to be set from the past assembly times of each plant (Puja 12-Dec-26). */
  assemblyDays: Record<DpPlant, number>;
  /** Receiving buffer (R): receipts are entered the next day. */
  receiveDays: number;
  /** Default delivery time per item group when the master has no row: `days` per `perQty` (blank = flat). */
  defaultLead: Record<string, { days: number; perQty: number | null }>;
  /** Grace days added to every delivery time (Puja 12-Dec-26: 2 days). */
  graceDays: number;
  /** Who approves requisitions besides the MD's "approve" right (emails). Sanjay and Sambhu (Puja 12-Dec-26). */
  approvers: string[];
  /** Plan-backed requisitions approve themselves (later, "based on BOM and delivery requirement"): off for now. */
  autoApprovePlanBacked: boolean;
  /** Weekly consolidated mail of drum production-entry flags (Puja 12-Dec-26). */
  flagMailTo: string[];
  /**
   * Closing tolerance of CFT items: a requisition or order is complete when what is left is within the larger of
   * `cftTol` CFT and `cftTolPct` % of its quantity (as the sheet is closed today: 1.11 left on 500). Counted items: 0.
   */
  cftTol: number;
  cftTolPct: number;
  /** The kinds of material the system raises indents for; leggings come on after the drum BOM is confirmed. */
  autoIndentKinds: string[];
  /**
   * Who gets the purchase person's list once a day (not approved, not ordered, PO awaited, late): the sign-in emails of
   * app users; the mail and the WhatsApp go to that user's address and mobile (lib/drum-purchase/daily-list.ts).
   */
  dailyListTo: string[];
};

export const DEFAULT_SETTINGS: DpSettings = {
  readyByCableDays: 4,
  readyByRaccoonDays: 1,
  battenCftPerDay: 1500,
  assemblyDays: { kgp: 1, dhulagori: 1 },
  receiveDays: 1,
  defaultLead: { flange: { days: 5, perQty: 100 } },
  graceDays: 2,
  approvers: [],
  autoApprovePlanBacked: false,
  flagMailTo: ["deepak@laserpowerinfra.com", "sambhu@laserpowerinfra.com"],
  cftTol: 1,
  cftTolPct: 1,
  autoIndentKinds: ["flange"],
  dailyListTo: [],
};

export const withDefaults = (v: unknown): DpSettings => {
  const s = (v ?? {}) as Partial<DpSettings>;
  return { ...DEFAULT_SETTINGS, ...s, assemblyDays: { ...DEFAULT_SETTINGS.assemblyDays, ...s.assemblyDays }, defaultLead: { ...DEFAULT_SETTINGS.defaultLead, ...s.defaultLead } };
};

export type LeadRule = { leadDays: number | null; perQty: number | null } | null;

/** Days from order to material at the plant: the master's row, else the default for the group; plus the grace days. null = not known. */
export function leadDays(qty: number, rule: LeadRule, group: string, s: DpSettings): number | null {
  const r = rule?.leadDays != null ? { days: rule.leadDays, perQty: rule.perQty } : s.defaultLead[group];
  if (!r) return null;
  const base = r.perQty ? r.days * Math.max(1, Math.ceil(qty / r.perQty)) : r.days;
  return base + s.graceDays;
}

/** Outer batten fitting days: 1 day per `battenCftPerDay` CFT, rounded up. */
export const fittingDays = (cft: number, s: Pick<DpSettings, "battenCftPerDay">) => (cft > 0 ? Math.ceil(cft / s.battenCftPerDay) : 0);

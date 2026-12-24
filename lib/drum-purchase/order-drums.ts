// Drum per contract + item, and whether outer leggings are asked for: the tab "RAW MATERIALS REQUIREMENT" of the sheet
// "Samrat_VINAY-DHIRAJ-RAW MATERIAL REQUIREMENT" (header on row 2; one row per contract + item), column A and AO:AU
// only. It was read once at the import, so contracts added and flags changed since were missing (guide of 23-Dec-26,
// 3A.1); now it is read on every drum purchase sync. FINANCIAL CLEARANCE (BL) is not read. The sheet is never written.
import type { PrismaClient } from "../generated/prisma/client.ts";

export const SAMRAT_SHEET = "1LYLR9h7LiWtqsFYS0eeBvrm-li-6XLUWm56R3KYMfSw";
const TAB = "RAW MATERIALS REQUIREMENT";

export type OrderDrum = { key: string; packLength: number | null; drumType: string | null; drumCode: string | null; drumName: string | null; outerFlag: string | null };
const cell = (v: unknown) => String(v ?? "").trim() || null;

/** Column A's rows and AO:AU's rows (the same row numbers) → one row per key; the header rows are skipped; a key written twice keeps the lower row. Pure. */
export function orderDrumsOf(a: unknown[][], b: unknown[][]): OrderDrum[] {
  const rows = new Map<string, OrderDrum>();
  for (let i = 2; i < a.length; i++) {
    const key = cell(a[i]?.[0]);
    if (!key) continue;
    const r = b[i] ?? []; // AO pack length, AP, AQ drum type, AR drum code, AS drum name, AT, AU outer legging
    const len = Number(cell(r[0])?.replace(/,/g, ""));
    rows.set(key, { key, packLength: Number.isFinite(len) && len > 0 ? len : null, drumType: cell(r[2]), drumCode: cell(r[3]), drumName: cell(r[4]), outerFlag: cell(r[6]) });
  }
  return [...rows.values()];
}

/** Reads the tab and replaces the app's copy. A read that comes back much shorter than what is held (a half-loaded sheet) changes nothing. */
export async function syncOrderDrums(db: PrismaClient) {
  const { batchGet } = await import("../sheets/client.ts");
  const [a, b] = await batchGet(SAMRAT_SHEET, [`'${TAB}'!A:A`, `'${TAB}'!AO:AU`]);
  const rows = orderDrumsOf(a, b);
  const held = await db.dpOrderDrum.count();
  if (rows.length < held * 0.8) throw new Error(`The sheet gave ${rows.length} contract items where ${held} are held: not replaced`);
  const parts = Array.from({ length: Math.ceil(rows.length / 2000) }, (_, i) => rows.slice(i * 2000, (i + 1) * 2000)); // under the driver's limit of values in one statement
  await db.$transaction([db.dpOrderDrum.deleteMany({}), ...parts.map((data) => db.dpOrderDrum.createMany({ data }))]);
  return { rows: rows.length, outerAsked: rows.filter((r) => r.outerFlag && !/^NOT\s+REQ/i.test(r.outerFlag)).length, notDecided: rows.filter((r) => !r.outerFlag).length };
}

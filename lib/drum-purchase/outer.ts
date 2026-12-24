// Outer leggings (guide of 23-Dec-26, 3.1; developer guide of 4-Dec-26, 5B.3). They are fitted after the inspection and
// before the dispatch, and only on a contract item whose flag asks for them (column AU of the Samrat sheet, set at MC
// creation; blank = not decided, never "not required"). So their need follows the dispatch side of an order, not drum
// assembly: needed by = the expected DI date − the fitting days, and never before the inspection.
// Two things are not recorded anywhere yet (the guide's open questions 6 and 7): the outer legging CFT per drum, and the
// expected DI date with the client's hold. The CFT comes from the drum BOM as soon as it has an outer legging line for
// the drum; until a DI date has a source, every line that asks for outer leggings is "Provisional (no DI)".
import { addDays } from "../cards/calendar.ts";
import { fittingDays, type DpSettings } from "./settings.ts";

export const OUTER_STATUS = ["To arrange", "Covered", "On hold – client", "Provisional (no DI)", "Not decided"] as const;
export type OuterStatus = (typeof OUTER_STATUS)[number];

/** The flag says outer leggings are not wanted. A blank flag does not say that. */
export const notRequired = (flag: string | null) => /^NOT\s+REQ/i.test(flag ?? "");

export type OuterIn = { flag: string | null; drums: number | null; cftPerDrum: number | null; diDate: string | null; inspection: string | null; hold: boolean; covered: boolean };

/** One contract item's outer leggings: the CFT, the day they are needed by, and where the line stands. Pure. */
export function outerLine(r: OuterIn, s: Pick<DpSettings, "battenCftPerDay">): { cft: number | null; needBy: string | null; status: OuterStatus } {
  const cft = r.drums !== null && r.cftPerDrum !== null ? Math.round(r.drums * r.cftPerDrum * 100) / 100 : null;
  const byDi = r.diDate ? addDays(r.diDate, -fittingDays(cft ?? 0, s)) : null;
  const needBy = byDi && r.inspection && byDi < r.inspection ? r.inspection : byDi; // the leggings go on after the inspection
  const status: OuterStatus = !r.flag?.trim() ? "Not decided" : r.hold ? "On hold – client" : !r.diDate ? "Provisional (no DI)" : r.covered ? "Covered" : "To arrange";
  return { cft, needBy, status };
}

const r2 = (n: number) => Math.round(n * 100) / 100;
const dayOf = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

/**
 * Every open contract line (the ERP's copy, quantity not yet billed) whose flag asks for outer leggings or is not
 * decided. Both plants: the contract lines carry no plant. The lines with a DI in hand first, then by inspection date.
 */
export async function loadOuter() {
  const { dbFor } = await import("../db.ts");
  const { dpSettings } = await import("./data.ts");
  const db = dbFor("kgp");
  const [lines, drums, bom, outerItems, offers, settings] = await Promise.all([
    db.salesContractLine.findMany({ select: { contractNo: true, itemCode: true, itemName: true, party: true, um: true, qtyOrdered: true, qtyDi: true, qtyBilled: true, slno: true } }),
    db.dpOrderDrum.findMany(),
    db.dpDrumBom.findMany(),
    db.dpItem.findMany({ where: { kind: "outer_batten" }, select: { code: true } }),
    db.salesOffer.findMany({ where: { proposeDate: { not: null }, qtyBalance: { gt: 0 } }, select: { contractNo: true, contractSlno: true, proposeDate: true } }),
    dpSettings(),
  ]);
  const squash = (s: string) => s.replace(/\s+/g, "");
  const drum = new Map(drums.map((d) => [squash(d.key), d]));
  const outer = new Set(outerItems.map((i) => i.code));
  const perDrum = new Map<string, number>();
  for (const b of bom) if (outer.has(b.itemCode)) perDrum.set(b.drumCode, (perDrum.get(b.drumCode) ?? 0) + b.qtyPerDrum);
  const inspection = new Map<string, string>();
  for (const o of offers) {
    const k = `${o.contractNo}|${o.contractSlno}`;
    const d = dayOf(o.proposeDate)!;
    if (!inspection.has(k) || d < inspection.get(k)!) inspection.set(k, d);
  }
  const rows = lines.flatMap((l) => {
    const d = drum.get(squash(`${l.contractNo}${l.itemCode}`)); // the sheet's key is the contract no. and the item code, joined
    const toDispatch = r2(l.qtyOrdered - l.qtyBilled);
    if (!d || notRequired(d.outerFlag) || toDispatch <= 0) return [];
    const metres = /^KM/i.test(l.um ?? "") ? toDispatch * 1000 : /^M/i.test(l.um ?? "") ? toDispatch : null;
    const count = metres !== null && d.packLength ? Math.ceil(metres / d.packLength - 1e-9) : null;
    const cftPerDrum = d.drumCode ? (perDrum.get(d.drumCode) ?? null) : null;
    // shortcut: no expected DI date and no client hold is recorded yet (guide open question 7), so these stay blank and a line that asks for outer leggings is provisional; give them their source here when it is confirmed.
    const line = outerLine({ flag: d.outerFlag, drums: count, cftPerDrum, diDate: null, inspection: inspection.get(`${l.contractNo}|${l.slno}`) ?? null, hold: false, covered: false }, settings);
    return [{
      key: d.key, party: l.party, item: l.itemName ?? l.itemCode, drum: d.drumName, drumCode: d.drumCode, flag: d.outerFlag?.trim() || "Not decided", unit: l.um, toDispatch, diInHand: r2(Math.max(0, l.qtyDi - l.qtyBilled)),
      drums: count, cftPerDrum, cft: line.cft, inspection: inspection.get(`${l.contractNo}|${l.slno}`) ?? null, diDate: null as string | null, needBy: line.needBy, status: line.status,
    }];
  });
  return rows.sort((a, b) => b.diInHand - a.diInHand || (a.inspection ?? "9").localeCompare(b.inspection ?? "9") || a.key.localeCompare(b.key));
}

// Poly Park routing of covered conductor, LT power cable and AB cable – the MD's rules of 16-Dec-26 (C7, M, N, O of
// prisma/data/polypark_ht_rules.json, from Jayanta's routing lists) with his answers of 17-Dec-26 (P: rates, Skip (12+7),
// LT inner / laying as HT, AB on DT-3, strands from the standard). Pure functions, like ht-rules.ts: a machine or a rate
// the rules do not give is held with its code (Q1, Q2, Q3), never filled from records. HT power cable is not routed here.
import rules from "../../prisma/data/polypark_ht_rules.json" with { type: "json" };
import { armouringRoute, HOLD_TEXT, htRoutes, innerRoute, insulationClasses, ltLayingRoute, rateOf, rcTapeOf, laserExt36, sqmmOf, type HtItem, type HtStage, type Route } from "./ht-rules.ts";

/** The product of a Poly Park order, from the SFG FG category (FG_LEVEL_4_NAME) and, for AB cable, the kV. */
export type Product = "HT" | "LT" | "AB_SMALL" | "AB_HT" | "COVERED";

/** null = a category no rule covers yet (railway, control, bare conductor …): not taken into the plan. */
export function productOf(category: string | null | undefined, cable?: string | null): Product | null {
  const c = (category ?? "").toUpperCase();
  if (/^HT POWER CABLE/.test(c)) return "HT";
  if (/COVERED CONDUCTOR/.test(c)) return "COVERED";
  if (/\bABC\b|AERIAL BUNCH/.test(c)) {
    const kv = /(\d+(?:\.\d+)?)\s*KV\b/i.exec(cable ?? "")?.[1];
    return kv && Number(kv) >= 6 ? "AB_HT" : "AB_SMALL";
  }
  if (/POWER CABLE/.test(c)) return "LT";
  return null;
}

type H = { code: string; text: string };
const held = (code: string, extra?: string): H => ({ code, text: extra ? `${HOLD_TEXT[code] ?? code} ${extra}` : (HOLD_TEXT[code] ?? code) });

/** A route with machines in order of choice; each machine's rate from a rule table for these classes – by default the
 *  rates of the LT / AB / covered conductor machines the MD gave on 17-Dec-26 (P6). */
function pick(stage: HtStage, rule: string, machines: string[], table: Parameters<typeof rateOf>[0] | null, classes: string[], noRate = "Q1"): Route {
  const t = table ?? rules.other;
  const choices = machines.map((machine) => ({ machine, ...rateOf(t, machine, classes) }));
  const first = choices[0];
  return { stage, classes, rule, choices, hold: !first ? held("Q2") : first.rate === null ? held(noRate, `${first.machine}: no rate given yet.`) : null };
}
const hold = (stage: HtStage, rule: string, code: string, extra?: string): Route => ({ stage, classes: [], rule, choices: [], hold: held(code, extra) });

/** Strands of a conductor written in its name: "(6/1/4.72)" = 7, "19/3.15" = 19, "61 STRAND" = 61; else null. */
export function strandsInName(name: string | null | undefined): number | null {
  const s = name ?? "";
  const st = /(\d+)\s*STRAND/i.exec(s);
  if (st) return Number(st[1]);
  const three = /\b(\d+)\s*\/\s*(\d+)\s*\/\s*\d+(?:\.\d+)?/.exec(s); // "6/1/4.72": 6 aluminium + 1 steel
  if (three) return Number(three[1]) + Number(three[2]);
  const two = /\b(\d+)\s*\/\s*\d+\.\d+/.exec(s); // "7/3.15": 7 wires of 3.15 mm
  return two ? Number(two[1]) : null;
}
/** A7 (MD 11-Dec-26): wires of a stranded cable conductor from IS 8130 – the smallest of 7 / 19 / 37 / 61 at or above the minimum. */
export const cableWires = (sqmm: number) => (sqmm <= 50 ? 7 : sqmm <= 150 ? 19 : sqmm <= 300 ? 37 : 61);
/** P14 (MD 17-Dec-26): strands written in the SFG name, else from the standard by the conductor size (A7). */
const strandsOf = (condItem: string | null, size: number | null) => strandsInName(condItem) ?? (size !== null ? cableWires(size) : null);

const conductorName = (it: HtItem) => [...(it.bom.CONDUCTOR ?? [])].join(" ") + " " + (it.cable ?? "");
const isAcs = (s: string) => /\bACS\b|ACSR|STEEL/i.test(s);
const isAlloy = (s: string) => /AAAC|AL-?\s?59|ALLOY/i.test(s);
const isPlain = (s: string) => /\bCG\b|\bEC\b|\bAAC\b|PLAIN ALUMIN/i.test(s);

/** C7: covered conductor – 7-strand plain aluminium only or alloy only → Skip 6; ACS / mixed or above 7 strands → MST-7. */
function coveredConductor(it: HtItem, condItem: string | null): Route {
  const name = `${condItem ?? ""} ${conductorName(it)}`;
  if (isAcs(name)) return pick("CONDUCTOR", "C7", ["MST-7"], rules.conductor, ["COVERED"]);
  const n = strandsInName(condItem) ?? strandsInName(it.cable) ?? strandsOf(null, sqmmOf(condItem) ?? it.sqmm);
  if (n === null) return hold("CONDUCTOR", "C7", "Q3", "Strands and size of the covered conductor are not in the SFG name (7 strands → Skip 6, more → MST-7).");
  if (n > 7) return pick("CONDUCTOR", "C7", ["MST-7"], rules.conductor, ["COVERED"]);
  // plain only or alloy only → Skip 6; plain and alloy mixed → MST-7 (C7)
  if (isPlain(name) && isAlloy(name)) return pick("CONDUCTOR", "C7", ["MST-7"], rules.conductor, ["COVERED"]);
  // P5 (MD 17-Dec-26): Skip 6 only, no second machine; 50 km/day (P6).
  if (isPlain(name) || isAlloy(name)) return pick("CONDUCTOR", "C7 (P5)", ["Skip 6"], rules.conductor, ["COVERED_S7_PLAIN"]);
  return hold("CONDUCTOR", "C7", "Q3", "Material (plain aluminium / alloy / ACS) not in the SFG name.");
}

/** M1–M3 (LT) and N1 (AB): conductor by strands; strands not in the SFG name from the standard (P14). */
function cableConductor(it: HtItem, rule: string, condItem: string | null, ab: boolean): Route {
  const size = sqmmOf(condItem) ?? (ab ? abCoresOf(it.cable).sqmm : it.sqmm);
  const n = strandsOf(condItem, size);
  if (n === null) return hold("CONDUCTOR", rule, "Q3", "Strands and size not in the SFG conductor name.");
  if (n === 7) return pick("CONDUCTOR", rule, ["Skip 6", "Skip 7"], rules.conductor, [size !== null && size > 50 ? "S7_CABLE_GT50" : "S7_CABLE_LE50"]);
  // P7 (MD 17-Dec-26): "Skip 3 / Skip 4" = Skip (12+7)-3 and Skip (12+7)-4; AB then Skip 12 (N1).
  if (n >= 12 && n <= 19) return pick("CONDUCTOR", `${rule} (P7)`, ab ? ["Skip (12+7)-3", "Skip (12+7)-4", "Skip 12"] : ["Skip (12+7)-3", "Skip (12+7)-4"], rules.conductor, ["S19_CABLE"]);
  if (!ab && n === 37) return pick("CONDUCTOR", "M3 (C2)", ["MST-2", "MST-7", "MST-1", "MST-6"], rules.conductor, ["S37"]);
  if (!ab && n === 61) return pick("CONDUCTOR", "M3 (C1)", ["MST-1"], rules.conductor, ["S61"]);
  return hold("CONDUCTOR", rule, "Q2", `${n} strands: no rule given.`);
}

/** M6: LT outer sheath – RC tape → Extruder 36 only; no RC tape up to 185 as HT (Ext 60, 59), 186–300 Ext 60 only, above 300 Ext 36; H8. */
function ltOuter(it: HtItem): Route {
  if (it.sqmm === null) return hold("FINISH", "M6", "Q3", "Size not in the item name.");
  const classes = [it.sqmm <= 185 ? "LE185" : "GT185"];
  if (it.armour?.kind === "strip" && it.sqmm > 185) classes.push("GT185_STRIP");
  if (it.armour?.kind === "wire" && !it.armour.aluminium) classes.push("GI_WIRE");
  const rc = rcTapeOf(it);
  if (rc) classes.push("RC_TAPE");
  const machines = rc || laserExt36(it) || it.sqmm > 300 ? ["Extruder 36"] : it.sqmm <= 185 ? ["Extruder 60", "Extruder 59"] : ["Extruder 60"];
  // P17 (MD 18-Dec-26): LT outer sheath at 8 km/day on its M6 machine.
  return pick("FINISH", rc ? "M6 (RC tape)" : laserExt36(it) ? "M6 (H8)" : "M6", machines, null, [...classes, "LT_OUTER"]);
}

/** AB cable: number of cores ("3 CORE X 70 + 1 CORE X 16 + 1 CORE X 50" = 5) and the phase size (the first sq mm). */
export function abCoresOf(cable: string | null | undefined): { cores: number | null; sqmm: number | null } {
  const s = cable ?? "";
  const cores = [...s.matchAll(/(\d+)\s*CORE/gi)].reduce((a, m) => a + Number(m[1]), 0) || null;
  const sq = /X\s*(\d+(?:\.\d+)?)\s*SQ/i.exec(s);
  return { cores, sqmm: sq ? Number(sq[1]) : null };
}

/**
 * N3 (MD 16-Dec-26): small AB laying. Up to 5 cores and up to 120 sq mm → Skip 1600 (laid and rewound there); above 5
 * cores up to 95 sq mm → DT-7, then Rewinding 15 (then 17); above 5 cores above 95 sq mm → DT-3, then Rewinding 2 (final
 * drum up to 2000) or Rewinding 20 (above 2000). The laid and finished AB cable is the SFG finish line.
 */
function abLaying(it: HtItem): Route {
  const { cores, sqmm } = abCoresOf(it.cable);
  if (cores === null || sqmm === null) return hold("FINISH", "N3", "Q3", "Cores or size not in the item name.");
  if (cores <= 5 && sqmm <= 120) return pick("FINISH", "N3 (laid and rewound on Skip 1600)", ["Skip 1600"], null, ["AB_LAY_SMALL"]);
  if (cores > 5 && sqmm <= 95) return pick("FINISH", "N3 (DT-7, then Rewinding 15, then 17)", ["DT-7"], null, ["AB_LAY_GT5_LE95"]);
  // N3, and P11 (MD 17-Dec-26) for up to 5 cores above 120 sq mm: DT-3, then Rewinding 2 / 20 by final drum (P12).
  return pick("FINISH", `${cores > 5 ? "N3" : "P11"} (DT-3, then Rewinding 2 or 20 by final drum)`, ["DT-3"], null, ["AB_LAY_DT3"]);
}

/**
 * The routes of a covered conductor, LT or AB order for the stages it has in SFG. `condItem` = the SFG name of the
 * conductor stage. Stages the rules do not give a machine for are held with their code.
 */
export function otherRoutes(product: Exclude<Product, "HT">, it: HtItem, stages: Set<HtStage>, condItem: string | null): Route[] {
  const out: Route[] = [];
  const has = (s: HtStage) => stages.has(s);
  if (product === "COVERED") {
    if (has("CONDUCTOR")) out.push(coveredConductor(it, condItem));
    if (has("INSULATION")) out.push(pick("INSULATION", "O3", ["Sioplass Line 2"], rules.insulation, ["COVERED"]));
    if (has("CURING")) out.push(pick("CURING", "O4", ["Boiler 2"], null, ["COVERED_CURING"]));
    if (has("FINISH")) out.push(pick("FINISH", "O5", ["Rewinding 24"], null, ["COVERED_REWIND"]));
    return out;
  }
  if (product === "LT") {
    if (has("CONDUCTOR")) out.push(cableConductor(it, "M1–M3", condItem, false));
    const big = it.sqmm !== null && it.sqmm > 150;
    if (has("INSULATION")) out.push(pick("INSULATION", "M4", big ? ["Extruder 60"] : ["Extruder 24"], null, [big ? "LT_INS_GT150" : "LT_INS_LE150"]));
    // P8 (MD 17-Dec-26): LT multi-core laying and inner sheath by the HT rules.
    if (has("LAYING")) out.push(ltLayingRoute(it));
    if (has("INNER")) out.push({ ...innerRoute(it, true), rule: "P8 (H5)" });
    if (has("ARMOURING")) out.push({ ...armouringRoute(it.armour, it.count), rule: "M5 (B3 / B4)" });
    if (has("FINISH")) out.push(ltOuter(it));
    return out;
  }
  // AB cable (N1–N4)
  if (has("CONDUCTOR")) out.push(cableConductor(it, "N1", condItem, true));
  if (has("INSULATION"))
    out.push(product === "AB_HT"
      ? pick("INSULATION", "N4 (5+2 = Sioplas Line 2)", ["Sioplass Line 2"], rules.insulation, it.kv !== null && it.sqmm !== null ? insulationClasses(it.kv, it.sqmm) : [])
      : pick("INSULATION", "N2", ["Extruder 24", "Extruder 40", "Extruder 23", "Extruder 41"], null, ["AB_INS"]));
  if (product === "AB_HT") {
    // N4 with P12 (MD 17-Dec-26): core → taping by the HT taping rules (F) → outer sheath by the HT rules (H) → laying on
    // DT-3 → rewinding on Rewinding 2 / 20 by final drum. The planner runs outer sheath before laying for HT AB.
    const ht = htRoutes(it, new Set<HtStage>(["TAPING", "FINISH"].filter((x) => has(x as HtStage)) as HtStage[]));
    out.push(...ht.filter((r) => r.stage === "TAPING").map((r) => ({ ...r, rule: `N4 (${r.rule})` })));
    out.push(...ht.filter((r) => r.stage === "FINISH").map((r) => ({ ...r, rule: `N4 / P12 (${r.rule})` })));
    if (has("LAYING")) out.push(pick("LAYING", "N4 / P12 (then Rewinding 2 or 20 by final drum)", ["DT-3"], null, ["AB_LAY_DT3"]));
    return out;
  }
  if (has("FINISH")) out.push(abLaying(it));
  return out;
}

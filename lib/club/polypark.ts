// Poly Park (Dhulagori) Club & Run rules of 8-Dec-26: prisma/data/polypark_club_and_run_rules_v1.json, codes PCR-….
// Pure functions. A plant follows them when its rulebook holds that ruleset (lib/club/load.ts).
import type { Check, Profile } from "./insight.ts";

/** Settings key of the Poly Park rulebook header, written by scripts/seed-rules.ts. */
export const PP_RULESET = "ruleset:Poly Park Club & Run";
/** Settings key: wire / strip count per armoured cable item, filled by the MD (PCR-I-01..03). */
export const PP_COUNTS = "pp_strip_wire_counts";
/** Item names are matched without regard to spacing or case ("AL/ARM WIRE" = "AL/ARM  WIRE"). */
export const countKey = (cable: string | null | undefined) => (cable ?? "").replace(/\s+/g, " ").trim().toUpperCase();
/** The wire / strip count of a cable item (B5), or null. */
export function countOf(counts: Record<string, number>, cable: string | null | undefined): number | null {
  if (!cable) return null;
  if (counts[cable] !== undefined) return counts[cable];
  const k = countKey(cable);
  for (const [c, n] of Object.entries(counts)) if (countKey(c) === k) return n;
  return null;
}
/** Lot size limits in km of armouring left (PCR-E-03, PCR-E-04). LT km count inside them (PCR-F-03). */
export const PP_LOT_KM = { wire: 20, strip: 30 };
export const COUNT_MAX = 84;

export type Armour = { kind: "strip" | "wire" | "tape"; aluminium: boolean; /** "4×0.6", "1.6"; null = the BOM names no size */ size: string | null };
export type PpExtra = {
  series: "L" | "SP" | null;
  /** Normal ("General") or IS conductor, read from the conductor name in SFG (MD 15-Dec-26); null = the name says neither. */
  grade: "General" | "IS" | null;
  armour: Armour | null;
  armLeftKm: number;
  feedMissing: boolean;
  /** Armouring machine from the wire / strip count (C1–C3); null = count not filled */ machine: string | null;
};

/** "400 SQ. MM. COMPACT CONDUCTOR - GENERAL (RDSS8)" -> General; "... - IS ..." -> IS (MD 15-Dec-26, PCR-D-03). */
export function gradeOf(conductorItem: string | null | undefined): "General" | "IS" | null {
  const s = (conductorItem ?? "").toUpperCase();
  return /\bGENERAL\b/.test(s) ? "General" : /\bIS\b/.test(s) ? "IS" : null;
}

/** "STEEL STRIP 4*0.60 MM (N)" -> steel strip 4×0.6. The grade in brackets is not part of the size. */
export function parseArmour(material: string | null): Armour | null {
  const s = (material ?? "").toUpperCase();
  const kind = /STRIP/.test(s) ? "strip" : /WIRE/.test(s) ? "wire" : /TAPE/.test(s) ? "tape" : null;
  if (!kind) return null;
  const m = /(\d+(?:\.\d+)?)(?:\s*[*X]\s*(\d+(?:\.\d+)?))?\s*MM/.exec(s);
  return { kind, aluminium: /ALUMIN/.test(s), size: m ? [m[1], m[2]].filter(Boolean).map(Number).join("×") : null };
}
export const armourText = (a: Armour | null) => (a ? `${a.aluminium ? "aluminium" : "steel"} ${a.kind} ${a.size ?? "(size not in BOM)"}` : null);

const EPS = 1e-6;
const r2 = (n: number) => Math.round(n * 100) / 100;

/** What the Poly Park checks need beyond the shared profile. */
export function ppExtra(mcNo: string | null, p: Profile, count: number | null = null, conductorItem: string | null = null): PpExtra {
  const arm = p.stages.ARMOURING;
  const armLeftKm = arm ? r2(Math.max(0, arm.net - arm.done)) : 0;
  // Feed of armouring = what the stage before has made and armouring has not yet taken.
  const prev = p.stages.INNER ?? p.stages.LAYING;
  const armour = parseArmour(p.armour);
  return {
    series: /^SP/i.test(mcNo ?? "") ? "SP" : /^L/i.test(mcNo ?? "") ? "L" : null,
    grade: gradeOf(conductorItem),
    armour,
    armLeftKm,
    feedMissing: armLeftKm > EPS && (!prev || prev.done - (arm?.done ?? 0) <= EPS),
    machine: armour && count ? machineFor(armour, count) : null,
  };
}

const show = (v: string | number | null | undefined) => (v === null || v === undefined || v === "" ? "not known" : String(v));

/** MD rules of 12-Dec-26 (B2): 10 to 20 percent over the lot limit is allowed and is no reason to split a lot. */
export const PP_LOT_TOLERANCE = 0.2;

/**
 * The Poly Park check table before an order joins a lot. Lots are made on armour size and armouring machine (B1); kV and
 * XLPE / PVC are no lot condition. MD rules 15-Dec-26 (the developer's "these checks are not made" is removed):
 * - HT and LT are never in one lot (SFG FG category "HT POWER CABLE …").
 * - General and IS conductor are never in one lot (PCR-D-03), read from the conductor name in SFG, not from the MC series.
 * - Conductor not started → no lot, unless a running lot makes the same conductor size (PCR-D-06).
 * - Feed missing → not into a running lot; an order whose conductor is made can become ready while the lot runs: shown (PCR-J-01).
 * Aluminium armour has its machines (B4); its size and count come from the IS standard (B6), whose tables are not in the app yet.
 */
export function ppChecks(o: Profile, lot: Profile[], running = false): Check[] {
  const x = o.pp!;
  const first = lot.find((p) => p.pp?.armour) ?? lot[0];
  const same = (code: string, label: string, pick: (p: Profile) => string | null): Check => {
    const mine = pick(o);
    const theirs = first ? pick(first) : null;
    return { code, label, ok: mine !== null && (!first || mine === theirs), order: show(mine), lot: first ? show(theirs) : "new lot", blocking: true };
  };
  const a = x.armour;
  const limit = a?.kind === "wire" ? PP_LOT_KM.wire : PP_LOT_KM.strip;
  const max = r2(limit * (1 + PP_LOT_TOLERANCE));
  const total = r2(lot.reduce((s, p) => s + (p.pp?.armLeftKm ?? 0), 0) + x.armLeftKm);
  // shortcut: an order is in one lot only, so an order bigger than the limit with its tolerance is let alone into a new
  // lot and marked "to split" into parts of about the limit (B9: order 1037, 72 km → lots of about 25 km).
  const parts = Math.ceil(x.armLeftKm / limit);
  const alone = !lot.length && x.armLeftKm > max + EPS;
  const machine = same("B1 machine", "Armouring machine: one per lot (B1, B3, B4)", (p) => p.pp?.machine ?? null);
  const size = same("B1", "Armour size (ERP BOM): one per lot, strip and wire apart", (p) => (p.pp?.armour?.size && p.pp.armour.kind !== "tape" ? armourText(p.pp.armour) : null));
  return [
    // Strip and wire, and two sizes, are never together: the whole armour text must match. A size missing from the BOM fails;
    // aluminium armour gets its size from the IS standard (B6): IS construction tables not in the app yet.
    a?.aluminium && !a.size ? { ...size, order: `${armourText(a)} – size from the IS standard (B6), IS tables not in the app yet` } : size,
    {
      code: "B2",
      label: `Lot km to armour (limit ${limit} km ${a?.kind === "wire" ? "wire" : "strip"}, up to ${max} km with the tolerance)`,
      ok: total <= max + EPS || alone,
      order: alone ? `${x.armLeftKm} km: split into ${parts} lots of about ${r2(x.armLeftKm / parts)} km` : `${x.armLeftKm} km`,
      lot: `${total} km with this order`,
      blocking: true,
    },
    // The machine is known once the MD has filled the wire / strip count (Strip-Wire Count tab); until then it is shown, not stopped.
    x.machine && (!first || first.pp?.machine) ? machine : { ...machine, ok: true, blocking: false, order: x.machine ?? "count not filled" },
    same("HT / LT", "HT and LT never in one lot (SFG FG category; MD 15-Dec-26)", (p) => (p.category === "HT" ? "HT" : "LT")),
    x.grade
      ? same("PCR-D-03", "General / IS conductor: one per lot (conductor name in SFG; MD 15-Dec-26)", (p) => p.pp?.grade ?? null)
      : { code: "PCR-D-03", label: "General / IS conductor: one per lot (conductor name in SFG; MD 15-Dec-26)", ok: false, order: "General / IS not in conductor name – to confirm", lot: first ? show(first.pp?.grade) : "new lot", blocking: true },
    {
      code: "PCR-D-06",
      label: "Conductor started, or a running lot makes the same conductor size",
      ok: o.conductorStarted || (running && lot.some((p) => p.conductorStarted && p.conductorSize !== null && p.conductorSize === o.conductorSize)),
      order: o.conductorStarted ? "started" : `not started (${show(o.conductorSize)} sq mm)`,
      lot: running ? "running" : "not running",
      blocking: true,
    },
    {
      code: "PCR-J-01",
      label: "Feed for armouring (a running lot takes no order whose feed is missing)",
      ok: !(running && x.feedMissing),
      order: x.feedMissing ? (o.conductorStarted ? "feed coming – can be ready while the lot runs" : "feed missing") : "feed ready",
      lot: running ? "running" : "not running",
      // An order whose conductor is made can become ready while the lot's armouring runs: shown, not stopped (PCR-J-01).
      blocking: !o.conductorStarted,
    },
  ];
}

const NO1 = "Armouring No-1";
const NO4 = "Armouring No-4";

/** The armouring machine of one item from its wire / strip count (PCR-H-01, H-02, H-05, H-06). null = no machine takes it. */
export function machineFor(a: Armour, count: number): string | null {
  if (!(count >= 1 && count <= COUNT_MAX) || a.kind === "tape") return null;
  if (a.aluminium) return count <= 18 ? "Armouring No-6 (or Multistrand 6)" : count <= 48 ? NO1 : NO4;
  if (a.kind === "strip") return count <= 48 ? NO1 : NO4;
  const mm = Number(a.size);
  if (!a.size || !(mm <= 4)) return null;
  // Anything No-1 can make is not run on No-4: wire up to 2.5 mm and up to 48 wires.
  return mm <= 2.5 && count <= 48 ? NO1 : NO4;
}

/** B1 (MD 12-Dec-26, replaces PCR-H-03 / H-04): lots are made on armour size and armouring machine, so a lot has one machine; two = null. */
export const lotMachine = (machines: string[]) => (new Set(machines).size === 1 ? machines[0] : null);

/** The checks that decide whether two whole lots may run as one: armour size, machine, lot km, HT / LT, General / IS. */
const MERGE_CODES = new Set(["B1", "B1 machine", "B2", "HT / LT", "PCR-D-03"]);

/**
 * Rule 8 (MD, 15-Dec-26): small lots are merged when every rule allows. For each pair of lots not finished, the lots that
 * could run as one – every order of one passes the merge checks against all the orders of both. Shown to the MD; the
 * app does not merge (the MD's lot sheet does, A5). Returns, per lot, "PL-06 (21.07 km together)".
 */
export function ppMergeHints(lots: { lotNo: string; members: Profile[] }[]): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const open = lots.filter((l) => l.members.length && l.members.some((p) => p.pp && p.pp.armLeftKm > EPS));
  for (const [i, a] of open.entries())
    for (const b of open.slice(i + 1)) {
      const all = [...a.members, ...b.members];
      const ok = all.every((m) => ppChecks(m, all.filter((x) => x !== m)).every((c) => c.ok || !c.blocking || !MERGE_CODES.has(c.code)));
      if (!ok) continue;
      const km = r2(all.reduce((s, p) => s + (p.pp?.armLeftKm ?? 0), 0));
      out.set(a.lotNo, [...(out.get(a.lotNo) ?? []), `${b.lotNo} (${km} km together)`]);
      out.set(b.lotNo, [...(out.get(b.lotNo) ?? []), `${a.lotNo} (${km} km together)`]);
    }
  return out;
}

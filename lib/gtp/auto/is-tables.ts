// IS tables for the GTP value-source rule (Puja, 11-Dec-26, project doc claude/GTP_VALUE_SOURCE_RULE.md): when the tender spec
// gives no value, the referenced standard's table decides; thickness rows are picked by the CALCULATED diameter under that layer
// (IS 10462-1). Only tables verified from the standard are here (IS 7098-2:2011, HT XLPE); any other standard is left blank and
// flagged, never guessed.

export interface IsValue { value: string; ref: string }

/** IS 7098-2 Table 4: nominal insulation thickness by voltage grade (kV, Uo/U as written in the grade). Min = tn - (0.1 + 0.1 tn). */
const T4: { match: RegExp; tn: number; grade: string }[] = [
  { match: /^6\.35\s*\/\s*11\b/, tn: 3.6, grade: "6.35/11 kV" },
  { match: /^11\s*\/\s*11\b/, tn: 5.5, grade: "11/11 kV (UE)" },
  { match: /^12\.7\s*\/\s*22\b/, tn: 6.0, grade: "12.7/22 kV" },
  { match: /^19\s*\/\s*33\b/, tn: 8.8, grade: "19/33 kV" },
];
const r2 = (v: number) => Math.round(v * 100) / 100;

export function insulationThickness(grade: string): IsValue | null {
  const g = grade.replace(/\s*kv\b/i, "").trim();
  // A bare "11" or "33" names U only: the earthed grade (6.35/11, 19/33) is the usual one but is not written, so it is not assumed.
  const row = T4.find((t) => t.match.test(g));
  if (!row) return null;
  const min = r2(row.tn - (0.1 + 0.1 * row.tn));
  return { value: `${row.tn} (nominal) / ${min} (minimum)`, ref: `IS 7098-2 Table 4, ${row.grade}; min = tn - (0.1 + 0.1 tn)` };
}

/** IS 7098-2 Table 5: inner sheath minimum by the calculated diameter over the laid-up cores. */
export function innerSheath(diaOverLaidUp: number): IsValue {
  const rows: [number, number, string][] = [[25, 0.3, "<= 25"], [35, 0.4, "25-35"], [45, 0.5, "35-45"], [55, 0.6, "45-55"], [Infinity, 0.7, "> 55"]];
  const [, t, band] = rows.find(([up]) => diaOverLaidUp <= up)!;
  return { value: `${t} (minimum)`, ref: `IS 7098-2 Table 5, dia over laid-up cores ${diaOverLaidUp} mm (${band})` };
}

/** IS 7098-2 Table 6: armour by the calculated diameter under armour. Both methods are permitted; the tender decides which. */
export function armour(diaUnder: number, kind: "strip" | "wire"): IsValue {
  const rows: [number, number | null, number, string][] = [
    [13, null, 1.4, "<= 13"], [25, 0.8, 1.6, "13-25"], [40, 0.8, 2.0, "25-40"], [55, 1.4, 2.5, "40-55"], [70, 1.4, 3.15, "55-70"], [Infinity, 1.4, 4.0, "> 70"],
  ];
  const [, strip, wire, band] = rows.find(([up]) => diaUnder <= up)!;
  const v = kind === "wire" || strip == null ? `${wire} round wire` : `${strip} x 4 strip`;
  return { value: v, ref: `IS 7098-2 Table 6, dia under armour ${diaUnder} mm (${band}), ${kind === "wire" || strip == null ? "round wire" : "flat strip"}` };
}

/** IS 7098-2 Table 7 (cl. 18.3.2, armoured): outer sheath minimum by the calculated diameter under the sheath. */
export function outerSheath(diaUnder: number): IsValue {
  const rows: [number, number, string][] = [
    [15, 1.24, "i"], [25, 1.4, "ii"], [35, 1.56, "iii"], [40, 1.72, "iv"], [45, 1.88, "v"], [50, 2.04, "vi"], [55, 2.2, "vii"],
    [60, 2.36, "viii"], [65, 2.52, "ix"], [70, 2.68, "x"], [75, 2.84, "xi"], [Infinity, 3.0, "xii"],
  ];
  const [, t, row] = rows.find(([up]) => diaUnder <= up)!;
  return { value: `${t} (minimum)`, ref: `IS 7098-2 Table 7 row ${row}, dia under sheath ${diaUnder} mm` };
}

/** The standard the draft may read tables from: IS 7098-2 only (HT XLPE). */
export const usesIs7098Part2 = (standard: string, insulation: string, kv: string) =>
  /7098\s*(\(|-|part)?\s*(2|ii)\b/i.test(standard) || (/xlpe/i.test(insulation) && parseFloat(kv) > 1.1 && parseFloat(kv) <= 33 && !standard);

/** "97.5 mm", "approx 45" -> 97.5; anything without one clear number -> null. */
export const mm = (text: string | undefined): number | null => {
  const m = String(text ?? "").match(/(\d+(?:\.\d+)?)/g);
  return m && m.length === 1 ? Number(m[0]) : null;
};

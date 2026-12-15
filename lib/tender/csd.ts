// Cable cross-section drawing (CSD) generator, built into the app (Puja, 15-Dec-26: "configure an inbuilt best feasible one, fields are
// added whenever a GTP requirement comes"). The drawing is made from a short list of fields per item line. Each value says where it came
// from, by the GTP value-source rule (claude/GTP_VALUE_SOURCE_RULE.md): what a person typed (tender / GTP), the IS table (IS 7098-2
// for HT XLPE only, the one verified here), a calculation (CALC), or blank. Blank thicknesses are never guessed: the layer is drawn
// thin and marked "to be filled", and the drawing says it is incomplete.
import { armour, innerSheath, insulationThickness, outerSheath, usesIs7098Part2 } from "../gtp/auto/is-tables.ts";
import { parseItem } from "../gtp/auto/parse-item.ts";

export interface CsdField { value: string; source: "ENTERED" | "ERP NAME" | "IS" | "CALC" | "BLANK"; ref?: string }
export const CSD_FIELDS = [
  ["cores", "No. of cores"], ["size", "Conductor size (sq mm)"], ["conductor", "Conductor material"], ["conductorDia", "Conductor diameter (mm)"],
  ["condScreen", "Conductor screen thickness (mm)"], ["insulation", "Insulation material"], ["insThk", "Insulation thickness (mm)"],
  ["insScreen", "Insulation screen thickness (mm)"], ["metalScreen", "Metallic screen (e.g. Cu tape 0.06 mm)"], ["innerThk", "Inner sheath thickness (mm)"],
  ["armour", "Armour (e.g. 4 x 0.8 strip, 1.6 wire, none)"], ["outerThk", "Outer sheath thickness (mm)"], ["outerMaterial", "Outer sheath material"],
  ["kv", "Voltage grade"], ["standard", "Standard"],
] as const;
export type CsdKey = (typeof CSD_FIELDS)[number][0];
export type CsdInputs = Partial<Record<CsdKey, string>>;
export type CsdSpec = Record<CsdKey, CsdField>;

const num = (v: string | undefined) => { const m = String(v ?? "").match(/\d+(?:\.\d+)?/); return m ? Number(m[0]) : null; };
const r1 = (v: number) => Math.round(v * 10) / 10;
/** Laid-up diameter over n equal round cores (circumscribing circle), d = core dia; 3.5 cores taken as 4. */
const layUp = (n: number, d: number) => d * (n <= 1 ? 1 : n === 2 ? 2 : n === 3 ? 2.155 : n <= 4 ? 2.414 : n === 5 ? 2.7 : n <= 7 ? 3 : 1 + 2 * Math.sqrt(n / Math.PI) * 1.1);

/** The fields: typed values first, then the ERP name, then IS 7098-2 (HT XLPE) and calculations; else blank. */
export function csdSpec(erpName: string, typed: CsdInputs, standard = ""): CsdSpec {
  const p = parseItem(erpName);
  const f = (k: CsdKey, fallback: CsdField | null): CsdField => (typed[k]?.trim() ? { value: typed[k]!.trim(), source: "ENTERED" } : fallback ?? { value: "", source: "BLANK" });
  const s: Partial<CsdSpec> = {};
  s.cores = f("cores", p.cores ? { value: p.cores, source: "ERP NAME" } : null);
  s.size = f("size", p.size ? { value: p.size, source: "ERP NAME" } : null);
  s.conductor = f("conductor", p.conductor ? { value: p.conductor, source: "ERP NAME" } : null);
  s.insulation = f("insulation", p.insulation ? { value: p.insulation, source: "ERP NAME" } : null);
  s.kv = f("kv", p.kv ? { value: p.kv, source: "ERP NAME" } : null);
  s.standard = f("standard", standard ? { value: standard, source: "ENTERED" } : null);
  const area = num(s.size.value);
  // CALC: diameter of a round compacted conductor of that area (fill factor 0.92), to be replaced by the BOM / GTP value when known
  s.conductorDia = f("conductorDia", area ? { value: String(r1(Math.sqrt((4 * area) / (Math.PI * 0.92)))), source: "CALC", ref: "round compacted, fill 0.92" } : null);
  const ht = usesIs7098Part2(s.standard.value, s.insulation.value, s.kv.value);
  const ins = ht ? insulationThickness(s.kv.value) : null;
  s.condScreen = f("condScreen", null);
  s.insThk = f("insThk", ins ? { value: String(num(ins.value)), source: "IS", ref: ins.ref } : null);
  s.insScreen = f("insScreen", null);
  s.metalScreen = f("metalScreen", null);
  // diameters for the IS thickness rows (IS 10462-1 fictitious method is not applied: calculated from the fields, marked CALC)
  const n = Math.ceil(num(s.cores.value) ?? 1);
  const core = (num(s.conductorDia.value) ?? 0) + 2 * ((num(s.condScreen.value) ?? 0) + (num(s.insThk.value) ?? 0) + (num(s.insScreen.value) ?? 0));
  const laid = r1(layUp(n, core));
  const armoured = p.armour !== "Unarmoured";
  const inner = ht && armoured && core ? innerSheath(laid) : null;
  s.innerThk = f("innerThk", inner ? { value: String(num(inner.value)), source: "IS", ref: inner.ref } : null);
  const underArm = r1(laid + 2 * (num(s.innerThk.value) ?? 0));
  const kind = /WIRE/i.test(erpName) ? "wire" : "strip";
  const arm = ht && armoured && core ? armour(underArm, kind) : null;
  s.armour = f("armour", !armoured ? { value: "none", source: "ERP NAME" } : arm ? { value: arm.value, source: "IS", ref: arm.ref } : null);
  const armT = /none/i.test(s.armour.value) ? 0 : (/x/i.test(s.armour.value) ? num(s.armour.value.split(/x/i)[1]) : num(s.armour.value)) ?? 0;
  const underOuter = r1(underArm + 2 * armT);
  const outer = ht && core ? outerSheath(underOuter) : null;
  s.outerThk = f("outerThk", outer ? { value: String(num(outer.value)), source: "IS", ref: outer.ref } : null);
  s.outerMaterial = f("outerMaterial", null);
  return s as CsdSpec;
}

const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** The drawing as an SVG page (A4 landscape proportions): cross-section, layer table with sources, title block. */
export function csdSvg(spec: CsdSpec, title: { docket: string; item: string; party?: string; date: string }): { svg: string; complete: boolean; missing: string[] } {
  const v = (k: CsdKey) => num(spec[k].value) ?? 0;
  const missing: string[] = (["conductorDia", "insThk", "outerThk"] as CsdKey[]).filter((k) => !spec[k].value).map((k) => CSD_FIELDS.find(([x]) => x === k)![1]);
  if (!/none/i.test(spec.armour.value) && !spec.armour.value) missing.push("Armour");
  const n = Math.ceil(v("cores") || 1);
  const thin = 0.3; // drawn width of a blank layer, marked "to be filled"
  const t = (k: CsdKey) => (spec[k].value ? v(k) : thin);
  const dc = v("conductorDia") || 5;
  const coreR = dc / 2 + v("condScreen") + t("insThk") + v("insScreen");
  const laidR = layUp(n, coreR * 2) / 2;
  const armT = /none/i.test(spec.armour.value) ? 0 : spec.armour.value ? ((/x/i.test(spec.armour.value) ? num(spec.armour.value.split(/x/i)[1]) : num(spec.armour.value)) ?? thin) : thin;
  const innerR = laidR + (n > 1 || armT ? t("innerThk") : 0);
  const armR = innerR + armT, outerR = armR + t("outerThk");
  const scale = 230 / outerR, cx = 300, cy = 300, S = (mm: number) => mm * scale;
  const circle = (r: number, fill: string, stroke = "#333") => `<circle cx="${cx}" cy="${cy}" r="${S(r).toFixed(1)}" fill="${fill}" stroke="${stroke}" stroke-width="1"/>`;
  const cores: string[] = [];
  const ring = n === 1 ? 0 : laidR - coreR;
  for (let i = 0; i < n; i++) {
    const a = (2 * Math.PI * i) / n - Math.PI / 2, x = cx + S(ring) * Math.cos(a), y = cy + S(ring) * Math.sin(a);
    const c = (r: number, fill: string) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${S(r).toFixed(1)}" fill="${fill}" stroke="#333" stroke-width="0.8"/>`;
    cores.push(c(coreR, "#e9eef7"), c(dc / 2 + v("condScreen"), "#444"), c(dc / 2, /cop/i.test(spec.conductor.value) ? "#c87533" : "#b8bcc4"));
  }
  const rows = CSD_FIELDS.map(([k, label]) => {
    const f = spec[k];
    return `<tr><td>${esc(label)}</td><td>${f.value ? esc(f.value) : "<b>to be filled</b>"}</td><td>${esc(f.source)}${f.ref ? ` - ${esc(f.ref)}` : ""}</td></tr>`;
  }).join("");
  const dia = `Approx. overall diameter: ${r1(outerR * 2)} mm${missing.length ? " (incomplete: blank layers drawn thin)" : " (calculated)"}`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600" width="600" height="600">
  ${circle(outerR, "#2b2b2b")}${armT ? circle(armR, "#8f969e") : ""}${circle(innerR, "#d9d2c3")}${circle(laidR, "#f4f1ea", "#bbb")}${cores.join("")}
  <text x="300" y="590" font-family="Arial" font-size="12" text-anchor="middle">${esc(dia)}</text></svg>`;
  const html = `<div class="csd"><div class="draw">${svg}</div><table class="layers"><tr><th>Parameter</th><th>Value</th><th>Source</th></tr>${rows}</table>
  <table class="title"><tr><td colspan="2"><b>CROSS SECTIONAL DRAWING (CSD)</b> - ${missing.length ? "DRAFT, INCOMPLETE" : "DRAFT"} for technical review</td></tr>
  <tr><td>Item</td><td>${esc(title.item)}</td></tr><tr><td>Docket</td><td>${esc(title.docket)}${title.party ? ` - ${esc(title.party)}` : ""}</td></tr>
  <tr><td>Date</td><td>${esc(title.date)}</td></tr><tr><td colspan="2">Laser Power &amp; Infra Limited. Not to scale; dimensions in mm.</td></tr></table></div>`;
  return { svg: html, complete: missing.length === 0, missing };
}

/** A printable page around the drawing (Print / Save as PDF from the browser). */
export const csdPage = (body: string, name: string) => `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(name)}</title><style>
  @page{size:A4 landscape;margin:12mm} body{font-family:Arial,sans-serif;font-size:11px;color:#111}
  .csd{display:grid;grid-template-columns:600px 1fr;gap:16px;align-items:start} .layers,.title{border-collapse:collapse;width:100%;margin-bottom:10px}
  .layers td,.layers th,.title td{border:1px solid #888;padding:3px 6px;text-align:left;vertical-align:top} .title{grid-column:1 / -1}
</style></head><body>${body}</body></html>`;

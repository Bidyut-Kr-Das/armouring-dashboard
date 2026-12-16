// Cable cross-section drawing (CSD) generator, built into the app (Puja, 15-Dec-26: "configure an inbuilt best feasible one, fields are
// added whenever a GTP requirement comes"). The drawing is made from a short list of fields per item line. Each value says where it came
// from, by the GTP value-source rule (claude/GTP_VALUE_SOURCE_RULE.md): what a person typed (tender / GTP), the IS table (IS 7098-2
// for HT XLPE only, the one verified here), a calculation (CALC), or blank. Blank thicknesses are never guessed: the layer is drawn
// thin and marked "to be filled", and the drawing says it is incomplete.
import { armour, innerSheath, insulationThickness, lt7098Armour, lt7098InnerSheath, lt7098Insulation, lt7098OuterSheath, outerSheath, usesIs7098Part2 } from "../gtp/auto/is-tables.ts";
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
  // LT XLPE (up to 1.1 kV): IS 7098-1 tables, read from the Laser copy (16-Dec-26)
  const lt = !ht && /xlpe/i.test(s.insulation.value) && (parseFloat(s.kv.value) || 1.1) <= 1.1;
  const armouredName = p.armour !== "Unarmoured";
  const ins = ht ? insulationThickness(s.kv.value) : lt && area ? lt7098Insulation(area, num(s.cores.value) === 1 && armouredName) : null;
  s.condScreen = f("condScreen", null);
  s.insThk = f("insThk", ins ? { value: String(num(ins.value)), source: "IS", ref: ins.ref } : null);
  s.insScreen = f("insScreen", null);
  s.metalScreen = f("metalScreen", null);
  // diameters for the IS thickness rows (IS 10462-1 fictitious method is not applied: calculated from the fields, marked CALC)
  const n = Math.ceil(num(s.cores.value) ?? 1);
  const core = (num(s.conductorDia.value) ?? 0) + 2 * ((num(s.condScreen.value) ?? 0) + (num(s.insThk.value) ?? 0) + (num(s.insScreen.value) ?? 0));
  const laid = r1(layUp(n, core));
  const armoured = p.armour !== "Unarmoured";
  const inner = armoured && core ? (ht ? innerSheath(laid) : lt ? lt7098InnerSheath(laid) : null) : null;
  s.innerThk = f("innerThk", inner ? { value: String(num(inner.value)), source: "IS", ref: inner.ref } : null);
  const underArm = r1(laid + 2 * (num(s.innerThk.value) ?? 0));
  const kind = /WIRE/i.test(erpName) ? "wire" : "strip";
  const arm = armoured && core ? (ht ? armour(underArm, kind) : lt ? lt7098Armour(underArm, kind) : null) : null;
  s.armour = f("armour", !armoured ? { value: "none", source: "ERP NAME" } : arm ? { value: arm.value, source: "IS", ref: arm.ref } : null);
  const armT = /none/i.test(s.armour.value) ? 0 : (/x/i.test(s.armour.value) ? num(s.armour.value.split(/x/i)[1]) : num(s.armour.value)) ?? 0;
  const underOuter = r1(underArm + 2 * armT);
  const outer = core ? (ht ? outerSheath(underOuter) : lt ? lt7098OuterSheath(underOuter, armoured) : null) : null;
  s.outerThk = f("outerThk", outer ? { value: String(num(outer.value)), source: "IS", ref: outer.ref } : null);
  s.outerMaterial = f("outerMaterial", null);
  return s as CsdSpec;
}

const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/**
 * Two formats (Puja, 16-Dec-26): "dimensioned" = the drawing with each layer's thickness written on it by a leader line, plus the
 * value / source table; "pictorial" = the same picture with each layer named by its material and the spec's parameters (standard,
 * voltage, cores x size), no dimensions.
 */
export type CsdFormat = "dimensioned" | "pictorial";

export function csdSvg(spec: CsdSpec, title: { docket: string; item: string; party?: string; date: string }, format: CsdFormat = "dimensioned"): { svg: string; complete: boolean; missing: string[] } {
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
  const scale = 200 / outerR, cx = 250, cy = 300, S = (mm: number) => mm * scale;
  const circle = (r: number, fill: string, stroke = "#333") => `<circle cx="${cx}" cy="${cy}" r="${S(r).toFixed(1)}" fill="${fill}" stroke="${stroke}" stroke-width="1"/>`;
  const cores: string[] = [];
  const ring = n === 1 ? 0 : laidR - coreR;
  let core0 = { x: cx, y: cy };
  for (let i = 0; i < n; i++) {
    const a = (2 * Math.PI * i) / n - Math.PI / 2, x = cx + S(ring) * Math.cos(a), y = cy + S(ring) * Math.sin(a);
    if (i === 0) core0 = { x, y };
    const c = (r: number, fill: string) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${S(r).toFixed(1)}" fill="${fill}" stroke="#333" stroke-width="0.8"/>`;
    cores.push(c(coreR, "#e9eef7"), c(dc / 2 + v("condScreen"), "#444"), c(dc / 2, /cop/i.test(spec.conductor.value) ? "#c87533" : "#b8bcc4"));
  }
  // leader lines: one per layer, from a point inside the layer to a label column on the right
  const val = (k: CsdKey, unit = " mm") => (spec[k].value ? `${spec[k].value}${/^[\d.]+$/.test(spec[k].value) ? unit : ""}` : "to be filled");
  const dims = format === "dimensioned";
  const labels: { r: number; at: { x: number; y: number }; text: string }[] = [
    { r: 0, at: { x: core0.x, y: core0.y }, text: dims ? `Conductor: ${spec.conductor.value || "-"} ${spec.size.value} sq mm, dia ${val("conductorDia")}` : `Conductor: ${spec.conductor.value || "-"}, ${spec.size.value} sq mm` },
    { r: 0, at: { x: core0.x + S(dc / 2 + v("condScreen") + t("insThk") / 2), y: core0.y }, text: dims ? `Insulation: ${spec.insulation.value || "-"}, ${val("insThk")}` : `Insulation: ${spec.insulation.value || "-"}` },
    ...(n > 1 || armT ? [{ r: (laidR + innerR) / 2, at: { x: 0, y: 0 }, text: dims ? `Inner sheath: ${val("innerThk")}` : "Inner sheath: extruded PVC" }] : []),
    ...(armT ? [{ r: (innerR + armR) / 2, at: { x: 0, y: 0 }, text: dims ? `Armour: ${spec.armour.value}` : `Armour: galvanised steel ${/wire/i.test(spec.armour.value) ? "round wire" : "flat strip"}` }] : []),
    { r: (armR + outerR) / 2, at: { x: 0, y: 0 }, text: dims ? `Outer sheath: ${spec.outerMaterial.value || "PVC"}, ${val("outerThk")}` : `Outer sheath: ${spec.outerMaterial.value || "PVC"}` },
  ];
  if (v("condScreen")) labels.splice(1, 0, { r: 0, at: { x: core0.x + S(dc / 2 + v("condScreen") / 2), y: core0.y - 2 }, text: dims ? `Conductor screen: ${val("condScreen")}` : "Conductor screen: semi-conducting" });
  if (spec.metalScreen.value) labels.push({ r: 0, at: { x: core0.x - S(coreR), y: core0.y }, text: dims ? `Metallic screen: ${spec.metalScreen.value}` : `Metallic screen: ${spec.metalScreen.value.replace(/[\d.]+\s*mm/gi, "").trim() || "copper"}` });
  const lead = labels.map((l, i) => {
    const ang = -Math.PI / 4 + (i * Math.PI) / 2 / Math.max(labels.length - 1, 1) - Math.PI / 4;
    const p = l.r ? { x: cx + S(l.r) * Math.cos(ang), y: cy + S(l.r) * Math.sin(ang) } : l.at;
    const ly = 70 + i * (460 / Math.max(labels.length - 1, 1));
    return `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="2.5" fill="#c00"/><polyline points="${p.x.toFixed(1)},${p.y.toFixed(1)} 480,${ly.toFixed(1)} 495,${ly.toFixed(1)}" fill="none" stroke="#c00" stroke-width="0.8"/>
    <text x="500" y="${(ly + 4).toFixed(1)}" font-family="Arial" font-size="12">${esc(l.text)}</text>`;
  }).join("");
  const params = [`Standard: ${spec.standard.value || "as per spec"}`, `Voltage grade: ${spec.kv.value || "-"}`, `Cores x size: ${spec.cores.value || "-"} x ${spec.size.value || "-"} sq mm`];
  const foot = dims ? `Approx. overall diameter: ${r1(outerR * 2)} mm${missing.length ? " (incomplete: blank layers drawn thin)" : " (calculated)"}` : params.join("   |   ");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 860 600" width="860" height="600">
  ${circle(outerR, "#2b2b2b")}${armT ? circle(armR, "#8f969e") : ""}${circle(innerR, "#d9d2c3")}${circle(laidR, "#f4f1ea", "#bbb")}${cores.join("")}${lead}
  <text x="430" y="590" font-family="Arial" font-size="12" text-anchor="middle">${esc(foot)}</text></svg>`;
  const rows = CSD_FIELDS.filter(([k]) => dims || !/Thk|Dia|Screen$/.test(k) || k === "metalScreen").map(([k, label]) => {
    const f = spec[k];
    const shown = dims ? f.value : f.value.replace(/(^|\s)[\d.]+\s*mm\b/gi, "").trim() || (/Thk|Dia/.test(k) ? "" : f.value);
    return `<tr><td>${esc(label)}</td><td>${shown ? esc(shown) : "<b>to be filled</b>"}</td>${dims ? `<td>${esc(f.source)}${f.ref ? ` - ${esc(f.ref)}` : ""}</td>` : ""}</tr>`;
  }).join("");
  const html = `<div class="csd"><div class="draw">${svg}</div><table class="layers"><tr><th>Parameter</th><th>${dims ? "Value" : "Material / parameter"}</th>${dims ? "<th>Source</th>" : ""}</tr>${rows}</table>
  <table class="title"><tr><td colspan="2"><b>CROSS SECTIONAL DRAWING (CSD)</b> - ${dims ? "with dimensions" : "materials and parameters (no dimensions)"} - ${missing.length && dims ? "DRAFT, INCOMPLETE" : "DRAFT"} for technical review</td></tr>
  <tr><td>Item</td><td>${esc(title.item)}</td></tr><tr><td>Docket</td><td>${esc(title.docket)}${title.party ? ` - ${esc(title.party)}` : ""}</td></tr>
  <tr><td>Date</td><td>${esc(title.date)}</td></tr><tr><td colspan="2">Laser Power &amp; Infra Limited. Not to scale${dims ? "; dimensions in mm" : ""}.</td></tr></table></div>`;
  return { svg: html, complete: missing.length === 0, missing };
}

/** A printable page around the drawing (Print / Save as PDF from the browser). */
export const csdPage = (body: string, name: string) => `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(name)}</title><style>
  @page{size:A4 landscape;margin:12mm} body{font-family:Arial,sans-serif;font-size:11px;color:#111}
  .csd{display:grid;grid-template-columns:860px 1fr;gap:16px;align-items:start} .layers,.title{border-collapse:collapse;width:100%;margin-bottom:10px}
  .dd{display:grid;grid-template-columns:760px 1fr;gap:16px;align-items:start} .layers td,.layers th,.title td{border:1px solid #888;padding:3px 6px;text-align:left;vertical-align:top} .title{grid-column:1 / -1}
</style></head><body>${body}</body></html>`;

// Drum drawing generator (Puja, 16-Dec-26: "the drum drawing generation logic is missing"). Rule: project doc DRUM_CAPACITY_STANDARD.md
// (14-Dec-26): freeboard 50 mm, winding efficiency 95 %, layers n = floor((F - B - 2 x 50) / (2 d)), turns per layer m = floor(T / d),
// capacity = sum(i = 0..n-1) pi x (B + d (2i + 1)) x m / 1000 x 0.95 m. A drum fixed by the GTP / tender is kept and only the length
// per drum is reconsidered; otherwise the item's standard drum (STD DRUM MAP) is checked first, then the smallest drum of the drum
// cost master that holds the length. d = the cable's overall diameter (CSD / spec assessment).
import type { Db } from "./sql.ts";
import { parseDrumSize, type DrumSize } from "./costing/export.ts";

export const FREEBOARD_MM = 50;
export const WINDING_EFF = 0.95;
const IN = 25.4;
const r1 = (v: number) => Math.round(v * 10) / 10;

export interface DrumFit { code: string; size: string; drum: DrumSize; layers: number; turns: number; capacityM: number; holds: boolean }

/** Capacity of a drum for a cable of overall diameter d (mm). */
export function drumCapacity(drum: DrumSize, d: number): { layers: number; turns: number; capacityM: number } {
  const F = drum.flangeIn * IN, B = drum.barrelIn * IN, T = drum.traverseIn * IN;
  const layers = Math.max(0, Math.floor((F - B - 2 * FREEBOARD_MM) / (2 * d)));
  const turns = Math.max(0, Math.floor(T / d));
  let m = 0;
  for (let i = 0; i < layers; i++) m += (Math.PI * (B + d * (2 * i + 1)) * turns) / 1000;
  return { layers, turns, capacityM: Math.floor(m * WINDING_EFF) };
}

/** The drum masters: STD DRUM COST rows (code, "F x B x T x flange thk" in inches). */
export async function drumMasters(db: Db): Promise<{ code: string; size: string; drum: DrumSize }[]> {
  const rows = (await db.query(`SELECT data->>'DRUM CODE' AS code, data->>'DRUM SIZE' AS size FROM sheet_snapshot
     WHERE sheet_key = 'CIRCULARS' AND tab_name = 'STD DRUM COST' AND nullif(btrim(data->>'DRUM CODE'), '') IS NOT NULL`)).rows;
  return rows.flatMap((r) => { const drum = parseDrumSize(r.size); return drum ? [{ code: String(r.code).trim(), size: String(r.size).trim(), drum }] : []; });
}

/** The drum for the line: the fixed one (GTP / tender), else the standard drum if it holds the length, else the smallest that does. */
export function chooseDrum(masters: { code: string; size: string; drum: DrumSize }[], od: number, lengthM: number, opts: { fixed?: string; standard?: string }): { fit: DrumFit | null; note: string } {
  const fitOf = (x: { code: string; size: string; drum: DrumSize }): DrumFit => { const c = drumCapacity(x.drum, od); return { ...x, ...c, holds: c.capacityM >= lengthM }; };
  if (opts.fixed) {
    const drum = parseDrumSize(opts.fixed);
    if (drum) {
      const f = fitOf({ code: "as per GTP / tender", size: opts.fixed, drum });
      return { fit: f, note: f.holds ? `drum fixed by the GTP / tender holds ${f.capacityM} m` : `drum fixed by the GTP / tender holds only ${f.capacityM} m against ${lengthM} m: reconsider the length per drum (up to 50 % tolerance allowed)` };
    }
  }
  const std = opts.standard ? masters.find((m) => m.code === opts.standard) : undefined;
  if (std) { const f = fitOf(std); if (f.holds) return { fit: f, note: `standard drum ${std.code} (STD DRUM MAP) holds ${f.capacityM} m` }; }
  const vol = (x: DrumSize) => x.flangeIn * x.flangeIn * x.traverseIn;
  const best = masters.map(fitOf).filter((f) => f.holds).sort((a, b) => vol(a.drum) - vol(b.drum))[0];
  if (best) return { fit: best, note: `${std ? `standard drum ${std.code} holds only ${fitOf(std).capacityM} m; ` : ""}smallest drum that holds ${lengthM} m: ${best.code} (${best.capacityM} m)` };
  return { fit: null, note: `no drum in the drum cost master holds ${lengthM} m of ${od} mm cable: split the length or choose a bigger drum` };
}

const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** Side elevation with dimensions, and the capacity working. */
export function drumSvg(f: DrumFit, info: { docket: string; item: string; od: number; lengthM: number; note: string; date: string }): string {
  const { drum } = f, F = drum.flangeIn * IN, B = drum.barrelIn * IN, T = drum.traverseIn * IN, t = drum.flangeThkIn * IN;
  const W = T + 2 * t, s = Math.min(420 / F, 360 / W), x0 = 140, y0 = 60, cx = x0 + (W * s) / 2, cy = y0 + (F * s) / 2;
  const rect = (x: number, y: number, w: number, h: number, fill: string) => `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" fill="${fill}" stroke="#222" stroke-width="1"/>`;
  const fullCable = F - 2 * FREEBOARD_MM;
  const dim = (x1: number, y1: number, x2: number, y2: number, label: string, dx = 0, dy = 0) =>
    `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#c00" stroke-width="0.8" marker-start="url(#a)" marker-end="url(#a)"/>
     <text x="${((x1 + x2) / 2 + dx).toFixed(1)}" y="${((y1 + y2) / 2 + dy).toFixed(1)}" font-family="Arial" font-size="11" fill="#c00" text-anchor="middle">${esc(label)}</text>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 560" width="640" height="560">
  <defs><marker id="a" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#c00"/></marker></defs>
  ${rect(x0 + t * s, cy - (fullCable * s) / 2, T * s, fullCable * s, "#cfd8e3")}
  ${rect(x0 + t * s, cy - (B * s) / 2, T * s, B * s, "#b08d57")}
  ${rect(x0, y0, t * s, F * s, "#8b6b3e")}${rect(x0 + (t + T) * s, y0, t * s, F * s, "#8b6b3e")}
  <line x1="${x0 - 20}" y1="${cy}" x2="${x0 + W * s + 20}" y2="${cy}" stroke="#555" stroke-dasharray="6 3"/>
  ${dim(x0 - 40, y0, x0 - 40, y0 + F * s, `F ${drum.flangeIn}" (${Math.round(F)} mm)`, -10)}
  ${dim(x0 + W * s + 40, cy - (B * s) / 2, x0 + W * s + 40, cy + (B * s) / 2, `B ${drum.barrelIn}" (${Math.round(B)} mm)`, 0, -4)}
  ${dim(x0 + t * s, y0 + F * s + 25, x0 + (t + T) * s, y0 + F * s + 25, `T ${drum.traverseIn}" (${Math.round(T)} mm)`, 0, 16)}
  <text x="${cx}" y="${y0 - 25}" font-family="Arial" font-size="11" text-anchor="middle">Flange thickness ${drum.flangeThkIn}" (${r1(t)} mm); cable kept ${FREEBOARD_MM} mm below the flange rim</text></svg>`;
  const rows: [string, string][] = [
    ["Drum", `${f.code} - ${f.size} (F x B x T x flange thk, inch)`], ["Cable overall diameter (d)", `${info.od} mm`], ["Length per drum required", `${info.lengthM} m`],
    ["Freeboard / winding efficiency", `${FREEBOARD_MM} mm / ${WINDING_EFF * 100} %`], ["Layers n = floor((F - B - 2 x 50) / 2d)", String(f.layers)],
    ["Turns per layer m = floor(T / d)", String(f.turns)], ["Capacity = sum pi (B + d(2i+1)) m / 1000 x 0.95", `${f.capacityM} m`], ["Result", info.note],
  ];
  return `<div class="dd"><div>${svg}</div><table class="layers"><tr><th>Parameter</th><th>Value</th></tr>${rows.map(([a, b]) => `<tr><td>${esc(a)}</td><td>${esc(b)}</td></tr>`).join("")}</table>
  <table class="title"><tr><td colspan="2"><b>DRUM DRAWING</b> - DRAFT for technical review (rule: DRUM_CAPACITY_STANDARD, 14-Dec-26)</td></tr>
  <tr><td>Item</td><td>${esc(info.item)}</td></tr><tr><td>Docket</td><td>${esc(info.docket)}</td></tr><tr><td>Date</td><td>${esc(info.date)}</td></tr>
  <tr><td colspan="2">Laser Power &amp; Infra Limited. Not to scale.</td></tr></table></div>`;
}

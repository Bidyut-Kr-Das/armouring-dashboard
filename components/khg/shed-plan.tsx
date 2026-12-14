"use client";
// Shed A, B, C full layout – the MD's working drawing (lib/khg-unit/shed-layout.ts), drawn to scale in metres: tap a block
// for its size and notes, zoom, and switch the crane / CCV / name layers. Same drawing as his layout app, in this app.
import { useRef, useState } from "react";
import { BLOCKS, GATES, KIND_LABEL, type BlockKind } from "../../lib/khg-unit/shed-layout.ts";

const CX = 82.8, CL = 105.72, CW = 65.264, H = 48.36;
const ACC = "#e0115f", WAIT = "#8a5a00", BLUE = "#2f5bd3";
const KIND: Record<BlockKind, { fill: string; stroke: string; dash?: string; opacity?: number }> = {
  m: { fill: "#cfe0ff", stroke: BLUE },
  s: { fill: "#eceef3", stroke: "#4f5872" },
  c: { fill: "#fde7ef", stroke: ACC },
  n: { fill: "#e3f4ee", stroke: "#0f6e56", dash: "1 .6" },
  x: { fill: ACC, stroke: ACC, dash: "1.2 .8", opacity: 0.12 },
  p: { fill: "#fff2d6", stroke: WAIT },
};
const lbl = { fontSize: 1.9, fontWeight: 600, fill: "#4f5872" } as const;
const ct = { fontSize: 1.7, fontWeight: 600, fill: WAIT } as const;
const crn = { stroke: WAIT, strokeOpacity: 0.55, strokeWidth: 0.2, strokeDasharray: "2 1", fill: "none" } as const;

/** The block's name inside its rectangle: one line, two lines, or only its id when the block is too small. */
function Name({ b }: { b: (typeof BLOCKS)[number] }) {
  const [id, l, , x, y, w, h] = b;
  const fit = (t: string) => Math.min(1.75, (w - 1) / (0.56 * t.length));
  const style = (fs: number) => ({ fontSize: fs, fontWeight: 600, fill: "#0e1530", pointerEvents: "none" as const });
  let fs = fit(l);
  if (fs >= 1.15) return <text x={x + w / 2} y={y + h / 2 + 0.6} textAnchor="middle" style={style(fs)}>{l}</text>;
  const a: string[] = [], b2: string[] = [];
  for (const wd of l.split(" ")) (a.join(" ").length < l.length / 2 ? a : b2).push(wd);
  const [l1, l2] = [a.join(" "), b2.join(" ")];
  fs = Math.min(fit(l1), fit(l2));
  if (fs >= 1.0 && h >= 3.6)
    return (
      <>
        <text x={x + w / 2} y={y + h / 2 - 0.3} textAnchor="middle" style={style(fs)}>{l1}</text>
        <text x={x + w / 2} y={y + h / 2 + fs + 0.1} textAnchor="middle" style={style(fs)}>{l2}</text>
      </>
    );
  return <text x={x + w / 2} y={y + h / 2 + 0.6} textAnchor="middle" style={style(1.6)}>{id}</text>;
}

export function ShedPlan() {
  const [zoom, setZoom] = useState(1);
  const [layers, setLayers] = useState({ crane: true, ccv: true, names: true });
  const [sel, setSel] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const b = BLOCKS.find((x) => x[0] === sel);
  const pick = (id: string) => {
    setSel(id);
    const blk = BLOCKS.find((x) => x[0] === id)!;
    const cv = box.current;
    if (cv) cv.scrollTo({ left: Math.max(0, ((blk[3] + 6) * (1400 * zoom)) / 214 - cv.clientWidth / 2), behavior: "smooth" });
  };
  const btn = "min-h-11 rounded-lg border border-line bg-surface px-3.5 text-md font-semibold";
  const layer = (k: keyof typeof layers, label: string) => (
    <button type="button" aria-pressed={layers[k]} className={`${btn} ${layers[k] ? "" : "opacity-50"}`} onClick={() => setLayers({ ...layers, [k]: !layers[k] })}>
      {label}
    </button>
  );
  return (
    <div>
      <div className="mb-2.5 flex flex-wrap items-center gap-2">
        <button type="button" className={btn} onClick={() => setZoom((z) => Math.max(0.4, z / 1.3))}>Zoom −</button>
        <button type="button" className={btn} onClick={() => setZoom((z) => Math.min(3, z * 1.3))}>Zoom +</button>
        <button type="button" className={btn} onClick={() => setZoom(box.current ? box.current.clientWidth / 1400 : 1)}>Fit</button>
        <span className="w-2" />
        {layer("crane", "Cranes")}
        {layer("ccv", "CCV line")}
        {layer("names", "Names")}
      </div>
      <div ref={box} className="max-h-[82vh] overflow-auto rounded-xl border border-line bg-white">
        <svg viewBox="-3 -9 214 80" style={{ width: 1400 * zoom, display: "block", height: "auto", fontFamily: "inherit" }} role="img" aria-label="Plan of sheds A, B and C with machines, stores, gates, cranes and the CCV line">
          <g fill="#fff" stroke="#0e1530" strokeWidth={0.35}>
            <rect x={0} y={H} width={30.3} height={CW - H} />
            <rect x={30.3} y={H} width={52.5} height={CW - H} />
            <rect x={CX} y={0} width={CL} height={CW} />
          </g>
          {[12.318, 34.318, H, 56.318].map((y) => (
            <line key={y} x1={y >= H ? 0 : CX} y1={y} x2={CX + CL} y2={y} stroke="#9aa3bd" strokeWidth={0.15} strokeDasharray="1 .8" />
          ))}
          {([[0, "A"], [12.318, "C"], [34.318, "F"], [H, "H"], [56.318, "L"], [CW, "N"]] as const).map(([y, g]) => (
            <text key={g} x={CX + CL + 1.2} y={y + 0.7} style={lbl}>{g}</text>
          ))}
          {Array.from({ length: 15 }, (_, i) => {
            const x = CX + CL - (i * CL) / 14;
            return (
              <g key={i}>
                <text x={x} y={-1.4} textAnchor="middle" style={lbl}>{i + 1}</text>
                {[0, 12.318, 34.318, 56.318, CW].map((y) => <rect key={y} x={x - 0.35} y={y - 0.35} width={0.7} height={0.7} fill="#0e1530" />)}
              </g>
            );
          })}
          <text x={CX + CL / 2} y={-4.2} textAnchor="middle" style={lbl}>Column grid 1 to 15 (equal spacing assumed) · Road side above</text>
          <g style={{ fontSize: 4, fontWeight: 700, fill: "#0e1530", opacity: 0.85 }}>
            <text x={2} y={H - 2}>Shed A</text>
            <text x={32} y={H - 2}>Shed B</text>
            <text x={CX + 1} y={-4.4}>Shed C</text>
          </g>
          <text x={1} y={CW + 3} style={lbl}>A: 30.3 × 16.9 m</text>
          <text x={31.5} y={CW + 3} style={lbl}>B: 52.5 × 16.9 m, 13 m high</text>
          <text x={CX + 1} y={CW + 3} style={lbl}>C: 105.72 × 65.26 m, clear 10.56 m · Jindal side below</text>
          {layers.crane && (
            <g>
              {([[0.5, 11.8, "5 T crane"], [12.8, 33.8, "15 T crane"]] as const).map(([a, b2, t]) => (
                <g key={t}>
                  {[a, b2].map((y) => <line key={y} x1={CX + 0.5} y1={y} x2={CX + CL - 0.5} y2={y} {...crn} />)}
                  <text x={CX + CL + 1.2} y={(a + b2) / 2 + 2.6} style={ct}>{t}</text>
                </g>
              ))}
              {[34.8, 55.8].map((y) => <line key={y} x1={CX + 0.5} y1={y} x2={CX + CL - 0.5} y2={y} {...crn} />)}
              <line x1={149} y1={34.6} x2={149} y2={56} stroke="#b07a10" strokeWidth={0.5} />
              <text x={116} y={34.1} textAnchor="middle" style={ct}>7.5 T zone: core drums, taping</text>
              <text x={168} y={34.1} textAnchor="middle" style={ct}>15 T zone: twister, CCV take-ups</text>
              <text x={CX + CL + 1.2} y={47.9} style={ct}>7.5 T + 15 T</text>
            </g>
          )}
          {GATES.map(([x, y, w, h, l, n]) => (
            <rect key={l + x + y} x={x} y={y} width={w} height={h} fill={n ? "none" : WAIT} stroke={n ? WAIT : undefined} strokeWidth={n ? 0.35 : undefined} strokeDasharray={n ? ".8 .5" : undefined}>
              <title>{l}</title>
            </rect>
          ))}
          {BLOCKS.map(([id, l, , x, y, w, h, k]) => {
            const s = KIND[k];
            return (
              <rect
                key={id}
                x={x} y={y} width={w} height={h} rx={0.5}
                fill={s.fill} fillOpacity={s.opacity} stroke={sel === id ? ACC : s.stroke} strokeWidth={sel === id ? 0.6 : 0.25} strokeDasharray={s.dash}
                tabIndex={0} role="button" aria-label={l} className="cursor-pointer"
                onClick={() => pick(id)}
                onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), pick(id))}
              />
            );
          })}
          {(() => {
            const c9 = BLOCKS.find((x) => x[0] === "C9");
            if (!c9) return null;
            const [, , , x, y, , h] = c9;
            return (
              <g pointerEvents="none">
                {[0, 1].map((j) => <line key={j} x1={x + 3 + j * 7} y1={y + 0.5} x2={x + 3 + j * 7} y2={y + h - 0.5} stroke={WAIT} strokeWidth={0.3} />)}
                {[0, 1, 2, 3].map((j) => <rect key={j} x={x + 1.5 + (j % 2) * 7} y={y + 2 + Math.floor(j / 2) * 9 + (j % 2) * 2} width={3} height={3} rx={0.3} fill="#fff2d6" stroke={WAIT} strokeWidth={0.25} />)}
              </g>
            );
          })()}
          {layers.names && <g>{BLOCKS.map((blk) => <Name key={blk[0]} b={blk} />)}</g>}
          {layers.ccv && (
            <g fill="none">
              <path d="M13 60.5 L84 60 L158 59.6" stroke={ACC} strokeWidth={0.7} />
              <path d="M164 58 C 166 56.5, 168 56, 170 55.5" stroke={ACC} strokeWidth={0.7} strokeDasharray="1 .6" />
              <path d="M38.5 49.5 C 30 42, 16 42, 8 50" stroke={BLUE} strokeWidth={0.45} strokeDasharray="1 .6" />
              <path d="M49.5 49.5 C 40 41, 18 40.5, 9 50" stroke={BLUE} strokeWidth={0.45} strokeDasharray="1 .6" />
              <text x={28} y={41.2} textAnchor="middle" style={{ ...ct, fill: BLUE }}>conductor up to A 3rd floor (overhead)</text>
              <text x={69} y={58.4} textAnchor="middle" style={{ ...ct, fill: ACC }}>catenary (overhead in B)</text>
            </g>
          )}
        </svg>
      </div>
      <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1.5 text-label text-ink-2">
        {(Object.keys(KIND) as BlockKind[]).map((k) => (
          <span key={k}>
            <i className="mr-1.5 inline-block h-[11px] w-4 rounded-sm align-[-1px]" style={{ background: KIND[k].opacity ? "transparent" : KIND[k].fill, border: `1px ${KIND[k].dash ? "dashed" : "solid"} ${KIND[k].stroke}` }} />
            {KIND_LABEL[k]}
          </span>
        ))}
        <span>
          <i className="mr-1.5 inline-block h-[11px] w-4 rounded-sm align-[-1px]" style={{ background: WAIT }} />
          Gate (dashed = new, not in R8)
        </span>
      </div>
      <div role="status" className={b ? "sticky bottom-2.5 mt-2.5 rounded-xl border-2 bg-surface px-3.5 py-3" : "hidden"} style={{ borderColor: ACC }}>
        {b && (
          <>
            <b className="text-lg">{b[0]} · {b[1]}</b>
            <div className="text-label text-ink-2">{b[2]} · {b[5]} × {b[6]} m</div>
            <div>{b[8]}</div>
          </>
        )}
      </div>
    </div>
  );
}

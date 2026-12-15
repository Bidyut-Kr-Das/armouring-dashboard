"use client";
// Shed A, B, C full layout – the drawing section of the app (reference/khg-apps/shed-layout.html): zoom buttons, layer
// buttons, the SVG plan to scale in metres with every block selectable, the legend and the info box. The source's script,
// as typed React; the classes and so every fill / stroke come from style.css. View only: nothing here writes anywhere.
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import {
  B, baseWidth, blockOf, COLUMN_YS, CRANE_BAYS, CL, CW, CX, GATES, GRID_LETTERS, GRID_LINES, gridX, H, infoOf, LAYERS, nameLines, portals,
  scrollLeftFor, VIEW_BOX, zoomFit, zoomIn, zoomOut, type LayerKey,
} from "@/lib/khg/apps/shed-layout";

const PORTALS = portals();
const hidden = (on: boolean) => (on ? undefined : { display: "none" });

/** The window event the "All blocks" table sends on a row tap (index.tsx passes the same name to the table). */
export const BLOCK_ROW_EVENT = "khg-shed-block";

export function Plan() {
  const cv = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const z = useRef(1);
  const [layers, setLayers] = useState<Record<LayerKey, boolean>>({ crane: true, ccv: true, names: true });
  const [sel, setSel] = useState<string | null>(null);

  /** The drawing's width for the zoom, as the source sets it. */
  const setZ = () => {
    if (svg.current && cv.current) svg.current.style.width = `${baseWidth(cv.current.clientWidth) * z.current}px`;
  };
  useEffect(setZ, []);

  const pick = (id: string) => {
    setSel(id);
    const b = blockOf(id);
    if (b && svg.current && cv.current) cv.current.scrollTo({ left: scrollLeftFor(b, svg.current.getBoundingClientRect().width, cv.current.clientWidth), behavior: "smooth" });
  };
  // A row tap in "All blocks" (the shared table's rowEvent) selects the block and brings the drawing into view, as in the source.
  useEffect(() => {
    const on = (e: Event) => {
      const id = String((e as CustomEvent<{ id?: unknown }>).detail?.id ?? "");
      if (!blockOf(id)) return;
      pick(id);
      cv.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    };
    window.addEventListener(BLOCK_ROW_EVENT, on);
    return () => window.removeEventListener(BLOCK_ROW_EVENT, on);
  }, []);
  const onKey = (id: string) => (e: KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      pick(id);
    }
  };
  const picked = sel ? blockOf(sel) : undefined;
  const info = picked && infoOf(picked);

  return (
    <section>
      <div className="bar">
        <button id="zo" type="button" onClick={() => { z.current = zoomOut(z.current); setZ(); }}>Zoom −</button>
        <button id="zi" type="button" onClick={() => { z.current = zoomIn(z.current); setZ(); }}>Zoom +</button>
        <button id="zf" type="button" onClick={() => { if (cv.current) z.current = zoomFit(cv.current.clientWidth); setZ(); }}>Fit</button>
        <span style={{ width: 8 }} />
        {LAYERS.map(([k, label]) => (
          <button key={k} type="button" className="lay" data-l={k} aria-pressed={layers[k]} onClick={() => setLayers((v) => ({ ...v, [k]: !v[k] }))}>
            {label}
          </button>
        ))}
      </div>
      <div className="canvas" id="cv" ref={cv}>
        <svg id="plan" ref={svg} viewBox={VIEW_BOX} role="img" aria-label="Plan of sheds A, B and C with machines, stores, gates, cranes and the CCV line">
          <rect className="bd" x={0} y={H} width={30.3} height={CW - H} />
          <rect className="bd" x={30.3} y={H} width={52.5} height={CW - H} />
          <rect className="bd" x={CX} y={0} width={CL} height={CW} />
          {GRID_LINES.map(([y, x1]) => <line key={y} className="gl" x1={x1} y1={y} x2={CX + CL} y2={y} />)}
          {GRID_LETTERS.map(([y, g]) => <text key={g} className="lbl" x={CX + CL + 1.2} y={y + 0.7}>{g}</text>)}
          {Array.from({ length: 15 }, (_, i) => {
            const x = gridX(i + 1);
            return (
              <g key={i}>
                <text className="lbl" x={x} y={-1.4} textAnchor="middle">{String(i + 1)}</text>
                {COLUMN_YS.map((y) => <rect key={y} className="col" x={x - 0.35} y={y - 0.35} width={0.7} height={0.7} />)}
              </g>
            );
          })}
          <text className="lbl" x={CX + CL / 2} y={-4.2} textAnchor="middle">Column grid 1 to 15 (equal spacing assumed) · Road side above</text>
          <text className="shed" x={2} y={H - 2}>Shed A</text>
          <text className="shed" x={32} y={H - 2}>Shed B</text>
          <text className="shed" x={CX + 1} y={-4.4}>Shed C</text>
          <text className="lbl" x={1} y={CW + 3}>A: 30.3 × 16.9 m</text>
          <text className="lbl" x={31.5} y={CW + 3}>B: 52.5 × 16.9 m, 13 m high</text>
          <text className="lbl" x={CX + 1} y={CW + 3}>C: 105.72 × 65.26 m, clear 10.56 m · Jindal side below</text>
          <g id="g-crane" style={hidden(layers.crane)}>
            {CRANE_BAYS.map(([a, b, t]) => (
              <g key={t}>
                {[a, b].map((y) => <line key={y} className="crn" x1={CX + 0.5} y1={y} x2={CX + CL - 0.5} y2={y} />)}
                <text className="ct" x={CX + CL + 1.2} y={(a + b) / 2 + 2.6}>{t}</text>
              </g>
            ))}
            {/* F–L: two fixed zones, decided 13-Dec */}
            {[34.8, 55.8].map((y) => <line key={y} className="crn" x1={CX + 0.5} y1={y} x2={CX + CL - 0.5} y2={y} />)}
            <line x1={149} y1={34.6} x2={149} y2={56} stroke="#b07a10" strokeWidth={0.5} />
            <text className="ct" x={116} y={34.1} textAnchor="middle">7.5 T zone: core drums, taping</text>
            <text className="ct" x={168} y={34.1} textAnchor="middle">15 T zone: twister, CCV take-ups</text>
            <text className="ct" x={CX + CL + 1.2} y={47.9}>7.5 T + 15 T</text>
          </g>
          {GATES.map(([x, y, w, h, l, n]) => (
            <rect key={`${x} ${y}`} className={`gate${n ? " new" : ""}`} x={x} y={y} width={w} height={h}>
              <title>{l}</title>
            </rect>
          ))}
          {B.map(([id, l, , x, y, w, h, k]) => (
            <rect
              key={id}
              className={`blk ${k}${sel === id ? " sel" : ""}`}
              x={x} y={y} width={w} height={h} rx={0.5}
              tabIndex={0} role="button" aria-label={l} data-id={id}
              onClick={() => pick(id)}
              onKeyDown={onKey(id)}
            />
          ))}
          {PORTALS.rails.map((r) => <line key={r.x} className="rail" x1={r.x} y1={r.y1} x2={r.x} y2={r.y2} />)}
          {PORTALS.boxes.map((p) => <rect key={`${p.x} ${p.y}`} className="blk p" x={p.x} y={p.y} width={3} height={3} rx={0.3} style={{ pointerEvents: "none" }} />)}
          <g id="g-names" style={hidden(layers.names)}>
            {B.map((b) =>
              nameLines(b).map((n, i) => (
                <text key={`${b[0]} ${i}`} className="bt" x={b[3] + b[5] / 2} y={n.y} textAnchor="middle" style={{ fontSize: `${n.size}px` }}>{n.text}</text>
              )),
            )}
          </g>
          <g id="g-ccv" style={hidden(layers.ccv)}>
            <path className="ccv" d="M13 60.5 L84 60 L158 59.6" />
            <path className="ccv" d="M164 58 C 166 56.5, 168 56, 170 55.5" strokeDasharray="1 .6" />
            <path d="M38.5 49.5 C 30 42, 16 42, 8 50" fill="none" stroke="#2f5bd3" strokeWidth={0.45} strokeDasharray="1 .6" />
            <path d="M49.5 49.5 C 40 41, 18 40.5, 9 50" fill="none" stroke="#2f5bd3" strokeWidth={0.45} strokeDasharray="1 .6" />
            <text className="ct" x={28} y={41.2} textAnchor="middle" style={{ fill: "#2f5bd3" }}>conductor up to A 3rd floor (overhead)</text>
            <text className="ct" x={69} y={58.4} textAnchor="middle" style={{ fill: "#e0115f" }}>catenary (overhead in B)</text>
          </g>
        </svg>
      </div>
      <div className="leg">
        <span><i style={{ background: "#cfe0ff", border: "1px solid #2f5bd3" }} />Machine</span>
        <span><i style={{ background: "#eceef3", border: "1px solid #888" }} />Store / WIP</span>
        <span><i style={{ background: "#fde7ef", border: "1px solid #e0115f" }} />CCV line</span>
        <span><i style={{ background: "#fff2d6", border: "1px solid #b07a10" }} />Drum handling (portals, rails)</span>
        <span><i style={{ border: "1px dashed #0f6e56" }} />Suggested by Claude</span>
        <span><i style={{ border: "1px dashed #e0115f" }} />To decide</span>
        <span><i style={{ background: "#b07a10" }} />Gate (dashed = new, not in R8)</span>
      </div>
      <div id="info" role="status" className={info ? "on" : undefined}>
        <b id="it">{info?.title}</b>
        <div className="meta" id="im">{info?.meta}</div>
        <div id="in">{info?.note}</div>
      </div>
    </section>
  );
}

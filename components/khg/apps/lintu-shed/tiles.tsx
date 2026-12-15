"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { AreaView, Bar, CardView } from "@/lib/khg/apps/lintu-shed";

const vars = (v: Record<string, string>) => v as CSSProperties;

function Card({ r }: { r: CardView }) {
  return (
    <div className="it" style={vars({ "--sc": r.colour })}>
      <div className="t">{r.id} · {r.title}</div>
      <div className="m">{r.owner}{r.vendor ? " · " + r.vendor : ""}</div>
      <div className="k">
        <span className={`chip ${r.done ? "ok" : r.late ? "bad" : ""}`}>{r.status}</span>{" "}
        {r.target ? <span className={`chip ${r.late ? "bad" : ""}`}>{r.late ? "Late · " : ""}target {r.target}</span> : <span className="chip">no target date</span>}
      </div>
      {r.blockers && <details><summary>Blockers</summary><pre>{r.blockers}</pre></details>}
      {r.next && <details><summary>Next actions</summary><pre>{r.next}</pre></details>}
      {r.lastUpdate && <details><summary>Last meeting update</summary><pre>{r.lastUpdate}</pre></details>}
    </div>
  );
}

function Bars({ bars, w }: { bars: readonly Bar[]; w: number[] }) {
  return (
    <div className="bars">
      {bars.map((b, i) => (
        <div className="bar" key={b[0]}>
          <span>{b[0]}</span>
          <i style={vars({ width: `${w[i]}%`, "--bc": b[2] })} />
          <b>₹{b[1]} L</b>
        </div>
      ))}
    </div>
  );
}

/** The area tiles and, under them, the detail of the tile tapped (tap again to close). */
export function Tiles({ areas }: { areas: AreaView[] }) {
  const [view, setView] = useState("");
  const det = useRef<HTMLElement>(null);
  const a = areas.find((x) => x.k === view);
  useEffect(() => {
    if (view) det.current?.scrollIntoView({ behavior: "smooth" });
  }, [view]);
  return (
    <>
      <section className="tiles">
        {areas.map((x) => (
          <button key={x.k} type="button" className={`tile ${x.red ? "late" : ""}`} style={vars({ "--tc": x.red ? "var(--bad)" : x.c })} aria-pressed={view === x.k} onClick={() => setView(view === x.k ? "" : x.k)}>
            <span className="hd">
              <span className="ic">{x.k}</span>
              <span><span className="tl">{x.n}</span><br /><span className="tm">{x.open} open in tracker</span></span>
            </span>
            <span>{x.red ? <span className="chip bad">{x.late} past date</span> : x.open ? <span className="chip amb">Open</span> : <span className="chip ok">Clear</span>}</span>
            <span className="tm">{x.now}</span>
          </button>
        ))}
      </section>
      <section ref={det}>
        {a && (
          <>
            <h3 style={vars({ "--tc": a.c })}>{a.n}</h3>
            {a.bars && (
              <>
                <Bars bars={a.bars} w={a.widths} />
                <p className="m">₹ lakh, without GST</p>
              </>
            )}
            <div className="it" style={vars({ "--sc": a.c })}>
              <ul style={{ margin: 0, paddingLeft: 18 }}>{a.facts.map((f) => <li key={f}>{f}</li>)}</ul>
            </div>
            {a.cards.length > 0 && (
              <>
                <h3 style={vars({ "--tc": a.c })}>Tracker rows</h3>
                {a.cards.map((r) => <Card key={r.id} r={r} />)}
              </>
            )}
          </>
        )}
      </section>
    </>
  );
}

import type { CSSProperties } from "react";
import { Manrope } from "next/font/google";
import { AGENDA, AGENDA_NOTE, DECIDED, KPIS, LINKS, QUESTIONS, QUESTIONS_NOTE, REVIEW, SUB, TITLE, loadLintu } from "@/lib/khg/apps/lintu-shed";
import { Refresh } from "./refresh";
import { Tiles } from "./tiles";
import "./style.css";

// The app's own face and weights (docs/khg-apps-rules.md section 7), on the wrapper only.
const manrope = Manrope({ variable: "--font-khg-lintu", weight: ["400", "600", "700", "800"], subsets: ["latin"] });

const left = (c: string): CSSProperties => ({ borderLeftColor: c });

// Lintu shed (reference/khg-apps/lintu-shed.html), read only: the open points come live from the Kharagpur Expansion
// tracker (MASTER › Tracker); the rest is the text typed into the app.
export default async function App() {
  const d = await loadLintu();
  return (
    <div className={`khg-lintu ${manrope.variable}`}>
      <header>
        <h1>{TITLE}</h1>
        <p className="sub">{SUB}</p>
        <div className="rev">{REVIEW}</div>
        <Refresh state={d.state} err={d.err} />
        {d.notes.map((n) => <div key={n} className="state err">{n}</div>)}
      </header>
      <main>
        <section className="kpis">
          {KPIS.map((k) => <div className="kpi" key={k.value}><b>{k.value}</b><span>{k.label}</span></div>)}
        </section>

        <Tiles areas={d.areas} />

        <section className="box" style={left("#455a64")}>
          <h2>Questions for Deepak ji</h2>
          <ol>{QUESTIONS.map((q) => <li key={q.t}>{q.b && <b>{q.b}</b>}{q.t}</li>)}</ol>
          <p className="m">{QUESTIONS_NOTE}</p>
        </section>

        <section className="box" style={left("#b35c00")}>
          <h2>Agenda for the next lintu review</h2>
          <ol>{AGENDA.map((t) => <li key={t}>{t}</li>)}</ol>
          <p className="m">{AGENDA_NOTE}</p>
        </section>

        <section className="box" style={left("var(--acc)")}>
          <h2>Already decided</h2>
          <ul>{DECIDED.map((t) => <li key={t}>{t}</li>)}</ul>
        </section>

        <section className="box">
          <h2>Open points in the tracker</h2>
          <ol>
            {d.open.length ? d.open.map((r, i) => (
              <li key={`${r.id}-${i}`}>
                <b>{r.id}:</b> {r.text} <span className={`chip ${r.late ? "bad" : ""}`}>{r.status}{r.late ? " · late" : ""}</span>
                {r.owner && <> <span className="m">{r.owner}</span></>}
              </li>
            )) : <li className="m">{d.loaded ? "Nothing open." : "Tracker not loaded."}</li>}
          </ol>
        </section>

        <section className="links">
          {LINKS.map((l) => <a key={l.href} href={l.href} target="_blank" rel="noopener">{l.label}</a>)}
        </section>
      </main>
    </div>
  );
}

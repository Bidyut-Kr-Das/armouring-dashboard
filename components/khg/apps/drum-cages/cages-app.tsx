"use client";

import { useEffect, useRef, useState, useTransition, type CSSProperties } from "react";
import { useRouter } from "next/navigation";
// Type imports only: the lib file reads the sheet (server only); its data and typed constants come through props.
import type { CagesData, CardVM, TileVM } from "@/lib/khg/apps/drum-cages";

const vars = (v: Record<string, string>) => v as CSSProperties;

/** Text typed into the source app, passed from the server (typed constants in lib/khg/apps/drum-cages.ts). */
export type CagesTexts = { nextReview: string; questions: readonly { lead: string; text: string }[]; questionsNote: string; sheetUrl: string };

function Tile({ t, pressed, onClick }: { t: TileVM; pressed: boolean; onClick: () => void }) {
  return (
    <button type="button" className={`tile ${t.red ? "late" : ""}`} style={vars({ "--tc": t.tc })} aria-pressed={pressed} onClick={onClick}>
      <span className="hd">
        <span className="ic">{t.id}</span>
        <span>
          <span className="tl">Cage {t.id}</span>
          <br />
          <span className="tm">
            {t.done} of {t.total} stages done
          </span>
        </span>
      </span>
      <span className="steps">
        {t.steps.map((s, i) => (
          <i key={i} className={s.cls} title={s.title} />
        ))}
      </span>
      <span>
        {t.all ? <span className="chip ok">Complete</span> : t.red ? <span className="chip bad">Late</span> : <span className="chip blue">On track</span>}{" "}
        <span className={`chip ${t.hoLate ? "bad" : ""}`}>{t.handover}</span>
      </span>
      <span className="tm">{t.line}</span>
    </button>
  );
}

function Card({ c }: { c: CardVM }) {
  return (
    <div className="it" style={vars({ "--sc": c.sc })}>
      <div className="t">{c.title}</div>
      <div className="m">{c.sub}</div>
      <div className="k">
        <span className={`chip ${c.statusCls}`}>{c.status}</span> {c.second && <span className={`chip ${c.second.cls}`}>{c.second.text}</span>}
      </div>
      {c.remarks && (
        <details>
          <summary>Remarks</summary>
          <pre>{c.remarks}</pre>
        </details>
      )}
      {c.lastMeeting && (
        <details>
          <summary>Last meeting update</summary>
          <pre>{c.lastMeeting}</pre>
        </details>
      )}
    </div>
  );
}

export function CagesApp({ data, texts }: { data: CagesData; texts: CagesTexts }) {
  const router = useRouter();
  const [loading, startRefresh] = useTransition();
  const [view, setView] = useState("");
  const det = useRef<HTMLElement>(null);
  const scroll = useRef(false);

  useEffect(() => {
    if (scroll.current && view) det.current?.scrollIntoView({ behavior: "smooth" });
    scroll.current = false;
  }, [view]);

  const tiles = data.ok ? data.model.tiles : [];
  const detail = data.ok ? data.model.details.find((d) => d.id === view) : undefined;
  const open = data.ok ? data.model.open : [];

  return (
    <>
      <header>
        <h1>Drum storage cages</h1>
        <p className="sub">Kharagpur · cages A, B, C and M · read live from the Drum Storage Cage Tracker</p>
        <div className="rev">{texts.nextReview}</div>
        <div>
          <button type="button" className="btn" onClick={() => startRefresh(() => router.refresh())}>
            Refresh
          </button>{" "}
          {loading ? <span className="state">Loading the sheet…</span> : data.ok ? <span className="state">{data.updated}</span> : <span className="state err">{data.message}</span>}
        </div>
      </header>
      <main>
        <section className="tiles">
          {tiles.map((t) => (
            <Tile
              key={t.id}
              t={t}
              pressed={view === t.id}
              onClick={() => {
                scroll.current = true;
                setView(view === t.id ? "" : t.id);
              }}
            />
          ))}
        </section>
        <section ref={det}>
          {detail && (
            <>
              <h3 style={vars({ "--tc": detail.c })}>Cage {detail.id} stages</h3>
              {detail.stages.map((c, i) => (
                <Card key={i} c={c} />
              ))}
              {detail.meeting.length > 0 && (
                <>
                  <h3 style={vars({ "--tc": detail.c })}>Cage {detail.id} meeting items still open</h3>
                  {detail.meeting.map((c, i) => (
                    <Card key={i} c={c} />
                  ))}
                </>
              )}
            </>
          )}
        </section>
        <section className="box">
          <h2>Open items</h2>
          <ol>
            {!data.ok ? (
              <li className="m">{data.message}</li>
            ) : open.length ? (
              open.map((o, i) => (
                <li key={i}>
                  <b>{o.lead}</b> {o.text}
                  {o.chip !== undefined && (
                    <>
                      {" "}
                      <span className="chip">{o.chip}</span>
                    </>
                  )}
                </li>
              ))
            ) : (
              <li>Nothing open.</li>
            )}
          </ol>
        </section>
        <section className="box" style={{ borderLeftColor: "#455a64" }}>
          <h2>Questions for Deepak ji</h2>
          <ol>
            {texts.questions.map((q) => (
              <li key={q.lead}>
                <b>{q.lead}</b> {q.text}
              </li>
            ))}
          </ol>
          <p className="m">{texts.questionsNote}</p>
        </section>
        <section className="links">
          <a href={texts.sheetUrl} target="_blank" rel="noopener">
            Open the tracker sheet
          </a>
        </section>
      </main>
    </>
  );
}

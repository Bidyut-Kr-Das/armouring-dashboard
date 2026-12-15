"use client";

import { Fragment, useEffect, useRef, useState, useTransition, type CSSProperties, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  LINKS, QUESTIONS, QUESTIONS_NOTE, SUBTITLE, TITLE,
  agenda, barOf, cnt, costRows, costTile, dueOf, fmtD, landOf, landSorted, lastRev, matColour, quoDet, quoLine, rateCards, statusChip, statusColour, wallOf, wk, wkDet,
  type Activity, type Day, type LandfillData, type LandfillLoad, type Rate,
} from "@/lib/khg/apps/land-filling";

type View = "" | "land" | "cost" | "bar" | "wall";
/** A CSS custom property of the source (--tc tile colour, --sc card colour). */
const cssVar = (name: "--tc" | "--sc", value: string) => ({ [name]: value }) as CSSProperties;
/** Sheet text with its line breaks kept. */
const Lines = ({ text }: { text: string }) => (
  <>
    {text.split("\n").map((l, i) => (
      <Fragment key={i}>
        {i > 0 && <br />}
        {l}
      </Fragment>
    ))}
  </>
);

function RateCards({ rates, re }: { rates: Rate[]; re?: RegExp }) {
  return (
    <>
      {rateCards(rates, re).map((c) => (
        <div className="it" style={cssVar("--sc", "#455a64")} key={c.it}>
          <div className="t">
            {c.it}
            {c.qty ? " · " + c.qty : ""}
          </div>
          {c.rows.map((r, i) => (
            <div className="k" key={i}>
              {r.st ? <span className={r.ok ? "chip ok" : "chip"}>{r.st}</span> : null} <b style={{ color: "var(--ink)" }}>{r.v}</b> {r.rate ? "· ₹" + r.rate : "· rate not entered"}
              {r.showQty ? " · " + r.qty : ""}
              {r.rem ? " · " + r.rem : ""}
            </div>
          ))}
          <div className="m">From the LAND FILLING RATE tab</div>
        </div>
      ))}
    </>
  );
}

function ActCard({ a, today }: { a: Activity; today: Day }) {
  const { due, lt } = dueOf(a, today);
  return (
    <div className="it" style={cssVar("--sc", lt ? "var(--bad)" : statusColour(a.status))}>
      <div className="t">
        {a.id} · {a.title}
      </div>
      <div className="m">
        {a.owner}
        {a.vendor ? " · " + a.vendor : ""}
      </div>
      <div className="k">
        <span className={`chip ${statusChip(a.status)}`}>{a.status || "—"}</span>{" "}
        {due ? (
          <span className={`chip ${lt ? "bad" : ""}`}>
            {lt ? "Late · " : ""}due {due}
          </span>
        ) : null}
      </div>
      {a.next ? (
        <div className="k">
          <b>Next:</b> <Lines text={a.next} />
        </div>
      ) : null}
      {a.blocker ? (
        <div className="k">
          <b>Blocker:</b> <Lines text={a.blocker} />
        </div>
      ) : null}
      {a.lastUpdate ? (
        <details>
          <summary>Last meeting update</summary>
          <pre>{a.lastUpdate}</pre>
        </details>
      ) : null}
    </div>
  );
}

function WeekDetail({ d, today }: { d: LandfillData; today: Day }) {
  const w = wkDet(d.veh, today);
  return (
    <>
      <h3 style={cssVar("--tc", "#8d6e3f")}>Vehicles for filling – last 7 days</h3>
      <div className="it" style={cssVar("--sc", "#8d6e3f")}>
        <div className="k">
          {w.mats.map((m, i) => (
            <Fragment key={m}>
              {i > 0 && " "}
              <span className="chip" style={{ background: matColour(m), color: "#fff" }}>
                {m}
              </span>
            </Fragment>
          ))}
        </div>
        {w.days.map((o) => (
          <div className="vd" key={o.d}>
            <span>{fmtD(o.d)}</span>
            <span className="vb">
              {o.parts.map((p) => (
                <i key={p.m} style={{ width: `${(100 * p.n) / w.mx}%`, background: matColour(p.m) }} />
              ))}
            </span>
            <b>{o.n}</b>
          </div>
        ))}
        <div className="k">
          <b>By supplier:</b> {w.bySupplier}
        </div>
        <div className="m">
          From the Daily Entries tab (one row = one vehicle).{w.fut ? ` ${w.fut} entry has a date later than today, so it is not counted – please check.` : ""}
        </div>
      </div>
    </>
  );
}

function QuoteDetail({ d }: { d: LandfillData }) {
  const L = quoDet(d.quo);
  return (
    <div className="it" style={cssVar("--sc", "#f2c14e")}>
      <div className="t">Quotations received: {L.length}</div>
      {L.map((x, i) => (
        <Fragment key={i}>
          <div className="k">
            <b style={{ color: "var(--ink)" }}>{x.vendor}</b> · {x.type} · {x.length} m · {x.date}
          </div>
          <div className="vd" style={{ gridTemplateColumns: "minmax(0,1fr) 6.5em" }}>
            <span className="vb">
              <i style={{ width: `${x.width}%`, background: x.lowest ? "var(--ok)" : "#455a64" }} />
            </span>
            <b>{x.total}</b>
          </div>
          <div className="m">
            {x.perMText}GST: {x.gstText}
            {x.fileHref ? (
              <>
                {" · "}
                <a href={x.fileHref} target="_blank" rel="noopener">
                  file
                </a>
              </>
            ) : null}
          </div>
          <div className="m">{x.remarks}</div>
        </Fragment>
      ))}
      <div className="k">
        <span className="chip amb">Your approval pending</span> Work starts only after compaction.
      </div>
    </div>
  );
}

function CostDetail({ d, today }: { d: LandfillData; today: Day }) {
  return (
    <>
      <h3 style={cssVar("--tc", "#0a7a45")}>Land filling cost</h3>
      {costRows(d, today).map((r) => (
        <div className="it" style={cssVar("--sc", r.over ? "var(--bad)" : "var(--ok)")} key={r.k}>
          <div className="t">{r.k}</div>
          <div className="k">
            <b>Spent:</b> {r.spent}
          </div>
          <div className="k">
            <b>Budget:</b> {r.budget}
          </div>
          {r.bar !== null ? (
            <div className="bar">
              <i style={{ width: `${r.bar}%`, background: r.over ? "var(--bad)" : "var(--ok)" }} />
            </div>
          ) : null}
          <div className="k">
            <b>By supplier:</b> {r.bySupplier}
          </div>
          <div className="m">Last 7 days: {r.week}</div>
        </div>
      ))}
      <p className="m">
        Spent = Amount column of Daily Entries (material bills only; roller, JCB and labour are not entered there yet). Entries dated after today are left out until corrected. Budget = Estimated Purchase in Requirements tab.
      </p>
      <h3 style={cssVar("--tc", "#0a7a45")}>Rates and vendors</h3>
      <RateCards rates={d.rates} />
    </>
  );
}

function Detail({ view, d, today }: { view: View; d: LandfillData; today: Day }) {
  if (view === "land")
    return (
      <>
        <WeekDetail d={d} today={today} />
        <h3 style={cssVar("--tc", "#8d6e3f")}>Land filling activities</h3>
        {landSorted(d.act).map((a) => (
          <ActCard a={a} today={today} key={a.id} />
        ))}
      </>
    );
  if (view === "wall")
    return (
      <>
        <h3 style={cssVar("--tc", "#455a64")}>Boundary wall</h3>
        <QuoteDetail d={d} />
        <RateCards rates={d.rates} re={/BOUNDARY/i} />
        {wallOf(d.act).map((a) => (
          <ActCard a={a} today={today} key={a.id} />
        ))}
      </>
    );
  if (view === "bar")
    return (
      <>
        <h3 style={cssVar("--tc", "#2a6fdb")}>Barricading of filled area</h3>
        <RateCards rates={d.rates} re={/BARRIC/i} />
        {barOf(d.act).map((a) => (
          <ActCard a={a} today={today} key={a.id} />
        ))}
      </>
    );
  if (view === "cost") return <CostDetail d={d} today={today} />;
  return null;
}

/** The app's screen: header, "Open right now", "Next review", the four tiles and the list a tile opens. */
export function LandfillApp({ data: d, today, updated, notices }: LandfillLoad) {
  const router = useRouter();
  const [loading, startLoad] = useTransition();
  const [view, setView] = useState<View>("");
  const det = useRef<HTMLElement>(null);
  useEffect(() => {
    if (view) det.current?.scrollIntoView({ behavior: "smooth" });
  }, [view]);

  const land = landOf(d.act), bar = barOf(d.act), wall = wallOf(d.act);
  const l = cnt(land, today), b = cnt(bar, today), w = cnt(wall, today);
  const rev = lastRev(d.mtgs, today), ag = agenda(d, today), week = wk(d.veh, today), cost = costTile(d, today);
  const tile = (v: Exclude<View, "">, colour: string, children: ReactNode) => (
    <button className="tile" type="button" style={cssVar("--tc", colour)} aria-pressed={view === v} onClick={() => setView(view === v ? "" : v)}>
      {children}
    </button>
  );

  return (
    <>
      <header>
        <h1>{TITLE}</h1>
        <p className="sub">{SUBTITLE}</p>
        <div className="rev" style={rev.background ? { background: rev.background } : undefined}>
          {rev.text}
        </div>
        <div>
          <button className="btn" type="button" onClick={() => startLoad(() => router.refresh())}>
            Refresh
          </button>{" "}
          <span className={`state${!loading && notices.length ? " err" : ""}`}>{loading ? "Loading the sheets…" : notices.length ? notices.join(" ") : updated}</span>
        </div>
      </header>
      <div className="main">
        <section className="box">
          <h2>Open right now</h2>
          <ol>
            <li>
              <b>Barricading of filled area:</b> {b.o.length} of {bar.length} open
              {b.ld.length ? (
                <>
                  {" "}
                  <span className="chip bad">{b.ld.length} late</span>
                </>
              ) : null}
              . Drawing (LF11) still not approved.
            </li>
            <li>
              <b>Boundary wall:</b> {w.o.length} of {wall.length} activities open. Bose precast quotation waiting for your approval.
            </li>
            <li>
              <b>Land filling:</b> {l.o.length} activities open, {l.ld.length} past their date.
            </li>
          </ol>
        </section>
        <section className="box" style={{ borderLeftColor: "#8d6e3f" }}>
          <h2>{ag.heading}</h2>
          <p className="m">{ag.why}</p>
          <ol>
            {ag.items.map((x, i) => (
              <li key={i}>
                <b>{x.head}</b>
                {x.text}
              </li>
            ))}
          </ol>
        </section>
        <section className="tiles">
          {tile(
            "land",
            "#8d6e3f",
            <>
              <span className="ic">LF</span>
              <span className="tl">Land filling</span>
              <span className="nums">
                <span className="chip">{l.o.length} open</span>
                <span className={`chip ${l.ld.length ? "bad" : "ok"}`}>{l.ld.length} past date</span>
                <span className="chip ok">{land.length - l.o.length} closed</span>
              </span>
              <span className="wk">
                <b>{week.count}</b> vehicles in last 7 days · {week.tonnes} t<br />
                <span className="m">{week.byMaterial}</span>
              </span>
              <span className="tm">Fly ash, compaction, GSB, stone dust, paving, drains</span>
            </>,
          )}
          {tile(
            "cost",
            "#0a7a45",
            <>
              <span className="ic">₹</span>
              <span className="tl">Land filling cost</span>
              <span className="wk">
                <b>{cost.spent}</b> spent so far{cost.budget ? ` of ${cost.budget} budget` : ""}
                <br />
                <span className="m">
                  Last 7 days {cost.week} · {cost.byMaterial}
                </span>
              </span>
            </>,
          )}
          {tile(
            "bar",
            "#2a6fdb",
            <>
              <span className="ic">BR</span>
              <span className="tl">Barricading of filled area</span>
              <span className="nums">
                <span className="chip">{b.o.length} open</span>
                <span className={`chip ${b.ld.length ? "bad" : "ok"}`}>{b.ld.length} past date</span>
              </span>
              <span className="tm">Sections of the filled site, as per drawing (LF11, LF12)</span>
            </>,
          )}
          {tile(
            "wall",
            "#455a64",
            <>
              <span className="ic">BW</span>
              <span className="tl">Boundary wall</span>
              <span className="nums">
                <span className="chip">{w.o.length} open</span>
                <span className="chip amb">Approval pending</span>
              </span>
              <span className="tm">
                {d.quo.length} quotation{d.quo.length === 1 ? "" : "s"}: {quoLine(d.quo, " · ")}
              </span>
            </>,
          )}
        </section>
        <section ref={det}>
          <Detail view={view} d={d} today={today} />
        </section>
        <section className="box" style={{ borderLeftColor: "#455a64" }}>
          <h2>Questions for Deepak ji</h2>
          <ol>
            {QUESTIONS.map((q) => (
              <li key={q.head}>
                <b>{q.head}</b>
                {q.text}
              </li>
            ))}
          </ol>
          <p className="m">{QUESTIONS_NOTE}</p>
        </section>
        <section className="links">
          {LINKS.map((x) => (
            <a href={x.href} target="_blank" rel="noopener" key={x.href}>
              {x.label}
            </a>
          ))}
        </section>
      </div>
    </>
  );
}

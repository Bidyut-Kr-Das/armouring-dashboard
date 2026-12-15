import { Red_Hat_Display, Red_Hat_Text } from "next/font/google";
import { AGENDA, DECIDED, FOOTER, HEAD, NAV, OPTIONS, PENDING, PLAN, QUESTIONS, SHEDS, SOURCES, questionHead, sectionId } from "@/lib/khg/apps/shed-layout-discussion";
import { OptionsStrip } from "./options-strip";
import { ServerTable } from "@/components/table/server-table";
import { A, Card, Fig, Rich, Svg, Timeline } from "./parts";
import "./style.css";

// The app's own fonts and weights (docs/khg-apps-rules.md section 7), on the wrapper only: style.css names them by
// these variables.
const display = Red_Hat_Display({ variable: "--font-sld-display", weight: ["600", "700"], subsets: ["latin"] });
const text = Red_Hat_Text({ variable: "--font-sld-text", weight: ["400", "500", "600"], subsets: ["latin"] });

const H3_GAP = { marginTop: 22 } as const;

/**
 * The "Shed A, B, C layout discussion" app (reference/khg-apps/shed-layout-discussion.html) inside the dashboard: the
 * same page, wording, drawings and colours. The source reads no sheet (everything is typed into it, as of 13-Dec-2026)
 * and has no button that writes or sends, so nothing is read live and nothing is switched off here.
 */
export default async function App() {
  return (
    <div className={`khg-shed-discussion ${display.variable} ${text.variable}`}>
      <header>
        <div className="wrap">
          <h1>{HEAD.title}</h1>
          <p>{HEAD.intro}</p>
          <div className="kpis">
            {HEAD.kpis.map((k) => (
              <div key={k.label} className="kpi"><b>{k.value}</b><span>{k.label}</span></div>
            ))}
          </div>
        </div>
      </header>

      <nav>
        <div className="wrap scroll">
          {NAV.map((n) => <A key={n.href} href={n.href} style={n.accent ? { color: "var(--acc)" } : undefined}>{n.label}</A>)}
        </div>
      </nav>

      <div className="wrap">
        <section id={sectionId("plan")}>
          <h2>{PLAN.title}</h2>
          <p className="lead">{PLAN.lead}</p>
          <div className="fig"><Svg d={PLAN.drawing} /></div>
          <p className="cap">{PLAN.cap}</p>
          <h3 style={H3_GAP}>{PLAN.r8.title}</h3>
          <Fig img={PLAN.r8.img} />
          <p className="cap">{PLAN.r8.cap}</p>
          <h3 style={H3_GAP}>{PLAN.machines.title}</h3>
          <p>{PLAN.machines.intro}</p>
          {/* The one shared table (CLAUDE.md); .khg-tbl keeps the app's element rules off it (style.css). */}
          <div className="khg-tbl"><ServerTable name="khg-sld-machines" machineCode="KGP" /></div>
          <p className="cap">{PLAN.machines.cap}</p>
          <h3 style={H3_GAP}>{PLAN.sent.title}</h3>
          <Timeline items={PLAN.sent.items} />
          <h3 style={H3_GAP}>{PLAN.praveen.title}</h3>
          <Fig img={PLAN.praveen.img} />
          <p className="cap">{PLAN.praveen.cap}</p>
        </section>

        {SHEDS.map((s) => (
          <section key={s.id} id={sectionId(s.id)}>
            <h2>{s.title}</h2>
            {s.alert && <div className="alert"><Rich parts={s.alert} /></div>}
            <div className="grid">{s.cards.map((c) => <Card key={c.title} c={c} />)}</div>
          </section>
        ))}

        <section id={sectionId("options")}>
          <h2>{OPTIONS.title}</h2>
          <div className="alert"><Rich parts={OPTIONS.alert} /></div>
          <p className="lead">{OPTIONS.lead}</p>
          <p className="o-leg">
            {OPTIONS.legend.flatMap((l) => [<i key={l.cls} className={l.cls} />, l.label])}
          </p>
          <OptionsStrip prev={OPTIONS.prev} next={OPTIONS.next}>
            {OPTIONS.items.map((o) => (
              <article key={o.title} className={o.now ? "opt now" : "opt"}>
                <h3>{o.title}<small>{o.sub}</small></h3>
                {o.drawing && <Svg d={o.drawing} className="osvg" />}
                {o.note && <p className="o-note">{o.note}</p>}
                <ul>{o.points.map((p, i) => <li key={i}><Rich parts={p} /></li>)}</ul>
              </article>
            ))}
          </OptionsStrip>
        </section>

        <section id={sectionId("decided")}>
          <h2>{DECIDED.title}</h2>
          <Timeline items={DECIDED.items} />
        </section>

        <section id={sectionId("questions")}>
          <h2>{QUESTIONS.title}</h2>
          <p className="lead">{QUESTIONS.lead}</p>
          <div>
            {QUESTIONS.items.map((q, i) => (
              <div key={q.topic} className="q">
                <div className="n">{questionHead(i, q.topic)}</div>
                <p>{q.question}</p>
                <p className="rec"><b>Recommended:</b> {q.recommended}</p>
              </div>
            ))}
          </div>
        </section>

        <section id={sectionId("agenda")}>
          <h2>{AGENDA.title}</h2>
          {AGENDA.cards.map((c) => <Card key={c.title} c={c} ordered />)}
        </section>

        <section id={sectionId("pending")}>
          <h2>{PENDING.title}</h2>
          <div className="khg-tbl"><ServerTable name="khg-sld-waiting" machineCode="KGP" /></div>
        </section>

        <section id={sectionId("sources")}>
          <h2>{SOURCES.title}</h2>
          <div className="grid">
            {SOURCES.items.map((s) => (
              <div key={s.title} className="card">
                <h3><A href={s.href}>{s.title}</A></h3>
                <p style={{ margin: 0, color: "var(--mute)" }}>{s.note}</p>
              </div>
            ))}
          </div>
        </section>
      </div>

      <footer><div className="wrap">{FOOTER}</div></footer>
    </div>
  );
}

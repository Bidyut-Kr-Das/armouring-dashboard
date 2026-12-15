// Shed A, B, C full layout – the MD's layout app (reference/khg-apps/shed-layout.html) inside the dashboard: same
// screens, wording, colours and fonts (docs/khg-apps-rules.md sections 6 and 7). The source reads no Google Sheet: its
// drawing data is typed in (lib/khg/apps/shed-layout.ts), so nothing is loaded live here. View only.
import { Red_Hat_Display, Red_Hat_Text } from "next/font/google";
import { ServerTable } from "@/components/table/server-table";
import { OPEN, revsNewestFirst, revTag } from "@/lib/khg/apps/shed-layout";
import { Plan } from "./plan";
import "./style.css";

// The app's own fonts, same weights as the source, on the wrapper only.
const display = Red_Hat_Display({ variable: "--font-red-hat-display", weight: ["600", "700"], subsets: ["latin"] });
const text = Red_Hat_Text({ variable: "--font-red-hat-text", weight: ["400", "500", "600"], subsets: ["latin"] });

export default async function App() {
  return (
    <div className={`khg-shed ${display.variable} ${text.variable}`}>
      <header>
        <div className="wrap">
          <span className="rev" id="revtag">{revTag()}</span>
          <h1>Shed A, B, C full layout: one drawing for all three sheds</h1>
          <p>To scale in metres, on Utkarsh R8 building sizes, Praveen&apos;s CCV route (10-Dec) and your 11-Dec drum plan. Tap any block for its size and notes. Zoom with the buttons; the drawing scrolls sideways on the phone. Every change you ask for becomes a new revision, listed at the bottom.</p>
        </div>
      </header>
      <main className="wrap">
        <Plan />

        <section>
          <h2>What this sketch shows</h2>
          <div className="grid">
            <div className="card">
              <h3>Base taken</h3>
              <ul>
                <li>Buildings from Utkarsh R8: C 105.72 × 65.26 m; B 52.5 × 16.9 m; A 30.3 × 16.9 m, floors at 6.4 and 12.2 m. A and B sit against the grid 15 wall of C, between grids H and N.</li>
                <li>Bays in C: A–C 12.3 m (5 T), C–F 22 m (15 T), F–L 22 m (15 T, second 7.5 T only if needed), L–N 8.9 m (no crane, CCV side).</li>
                <li>CCV route as Praveen drew it: tower in A, pay-offs in B, take-ups at the grid 15 end of C on the H–L side, pull-out capstans about 80 m into C along L–N.</li>
                <li>Drum plan of 11-Dec: 3600 drums from drum twister to armouring pay-off (crane); 4200 only from armouring take-up to outer sheath, on four travelling portals on two rails; outer sheath cut at 500 m.</li>
              </ul>
            </div>
            <div className="card">
              <h3>Main moves compared with the rough layout</h3>
              <ul>
                <li>CCV take-ups now at the grid 15 end of F–L (H–L side), so the strander and drum twister move towards grid 1.</li>
                <li>Sheathing and armouring run side by side in C–F, with the four 4200 portals at the grid 1 end between armouring take-up and sheathing pay-off, face to face.</li>
                <li>Drum twister take-up (3600) sits next to the armouring pay-off, so the 15 T crane lift is short.</li>
                <li>Strander placed in F–L on the H–L side towards grid 1; conductor drums go by hydra to the CCV pay-offs in B along the L–N side.</li>
                <li>Wire drawing, rod store and armour wire store stay in the 5 T road-side bay.</li>
              </ul>
            </div>
            <div className="card">
              <h3>Gates</h3>
              <ul>
                <li>Four 6 × 6 m shutters on the end walls, as in R8: two at grid 1 (material and empty drums in), two at grid 15.</li>
                <li>Openings from C into B (grid 15 wall, H–N) and from B into A.</li>
                <li>Dashed: two new road-side gates, rod in near grid 2 and dispatch near grid 13. Not in R8.</li>
              </ul>
            </div>
            <div className="card">
              <h3>Points to decide on this drawing</h3>
              <ol id="open">{OPEN.map((o) => <li key={o}>{o}</li>)}</ol>
            </div>
          </div>
        </section>

        <section>
          <h2>All blocks</h2>
          <p style={{ color: "var(--mute)", marginTop: -6 }}>Sizes are typical estimates (length × width, metres) until vendor drawings come. Tap a row to find it on the drawing.</p>
          {/* The one shared table (CLAUDE.md); .khg-tbl keeps the app's element rules off it (style.css). */}
          <div className="khg-tbl">
            <ServerTable name="khg-shed-blocks" machineCode="KGP" rowEvent="khg-shed-block" />
          </div>
        </section>

        <section>
          <h2>Revisions</h2>
          <div className="card">
            <ul id="revs">
              {revsNewestFirst().map(([name, what]) => (
                <li key={name + what}><b>{name}</b>: {what}</li>
              ))}
            </ul>
          </div>
        </section>
      </main>
      <footer>
        <div className="wrap">Working drawing for internal discussion only. Not sent to anyone. Sources: Utkarsh R8 (15-May-2026), Praveen&apos;s KGP NEW CCV LINE drawing (10-Dec-2026), 11-Dec crane meeting, your instructions in chats 30-Nov to 13-Dec.</div>
      </footer>
    </div>
  );
}

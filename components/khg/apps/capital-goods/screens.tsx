"use client";
import { resultsFor, type Run } from "@/lib/khg/apps/purchase-manager";
import { ServerSearch } from "./server-search";

import { useState, type ReactNode } from "react";
import { BASE, GPTS, RFQ, compare, norm, rfqSent, type BaseRow, type Vendor } from "@/lib/khg/apps/capital-goods";

/** Vendors all: every company found in the vendor search, by sheet tab, with the RFQs that went to it. */
export function Base({ base, vendors }: { base: Record<string, BaseRow[] | null>; vendors: Vendor[] }) {
  const [t, setT] = useState(BASE[0]);
  const [f, setF] = useState("");
  const [q0, setQ] = useState("");
  const d = base[t];
  const sent = rfqSent(vendors);
  const q = q0.trim().toLowerCase();
  const rows = (d ?? []).map((x) => ({ ...x, s: sent.get(norm(x.n)) ?? [] }));
  const L = rows.filter((x) => (!f || (f === "y" ? x.s.length > 0 : !x.s.length)) && (!q || (x.n + " " + x.c + " " + x.m).toLowerCase().includes(q)));
  return (
    <>
      <p className="sub" style={{ marginBottom: 10 }}>
        Every company found in the vendor search (Firecrawl + ChatGPT), by sheet tab. A tag shows which RFQs went to it.
      </p>
      <div className="filters">
        <select aria-label="Vendor list" value={t} onChange={(e) => setT(e.target.value)}>
          {BASE.map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
        <select aria-label="RFQ sent" value={f} onChange={(e) => setF(e.target.value)}>
          <option value="">All companies</option>
          <option value="y">RFQ sent</option>
          <option value="n">No RFQ sent</option>
        </select>
        <input type="search" placeholder="Search company, city or machine" aria-label="Search vendor base" value={q0} onChange={(e) => setQ(e.target.value)} />
      </div>
      <p className="state">{d ? `${L.length} of ${rows.length} companies in ${t}` : `Could not read ${t}`}</p>
      <div className="list">
        {!d ? null : L.length ? (
          L.map((x, i) => (
            <div key={i} className="v">
              <span className="n">{x.n}</span>
              <span className="m">
                {x.c}
                {x.c && x.m ? " · " : ""}
                {x.m}
              </span>
              <span className="m">
                {[x.ph, x.em].filter(Boolean).join(" · ")}
                {/^https:\/\//.test(x.w) && (
                  <>
                    {" "}
                    ·{" "}
                    <a href={x.w} target="_blank" rel="noopener">
                      website
                    </a>
                  </>
                )}
              </span>
              {x.s.length > 0 && (
                <span className="m">
                  {x.s.map((r, j) => (
                    <span key={r}>
                      {j > 0 && " "}
                      <span className="chip offer">RFQ: {r}</span>
                    </span>
                  ))}
                </span>
              )}
            </div>
          ))
        ) : (
          <p className="empty">No company matches.</p>
        )}
      </div>
    </>
  );
}

/**
 * Compare offers: the RFQ picker, the title and the note of the source; the rates are a data table, so they are shown
 * in the one shared table (`table`, rendered on the server), which has its own search and filters.
 */
export function Compare({ vendors, crfq, setCrfq, table }: { vendors: Vendor[]; crfq: string; setCrfq: (k: string) => void; table: ReactNode }) {
  return (
    <>
      <h2 style={{ margin: "0 0 4px", fontSize: 22 }}>Compare offers: {crfq}</h2>
      <div className="seg">
        {Object.values(RFQ).map((k) => (
          <button key={k} type="button" aria-pressed={k === crfq} onClick={() => setCrfq(k)}>
            {k}
          </button>
        ))}
      </div>
      <p className="sub" style={{ marginBottom: 10 }}>
        {compare(vendors, crfq).note}
      </p>
      <div className="scroll">{table}</div>
    </>
  );
}

/** ChatGPT commands: each command with its Copy button (copies on this device only). */
export function Gpt({ runs }: { runs: readonly Run[] }) {
  const [done, setDone] = useState<Record<number, string>>({});
  const copy = async (i: number, pre: HTMLElement | null) => {
    try {
      await navigator.clipboard.writeText(GPTS[i].x);
      setDone((d) => ({ ...d, [i]: "Copied – now paste in ChatGPT" }));
    } catch {
      if (pre) {
        const r = document.createRange();
        r.selectNodeContents(pre);
        const s = window.getSelection();
        s?.removeAllRanges();
        s?.addRange(r);
      }
      setDone((d) => ({ ...d, [i]: "Selected – press Copy" }));
    }
  };
  return (
    <>
      <h2 style={{ margin: "0 0 4px", fontSize: 22 }}>ChatGPT commands</h2>
      <p className="sub" style={{ marginBottom: 12 }}>
        Run a command on the server here (Claude searches the web; the answer shows below it and is saved for the manager), or tap Copy and paste it into ChatGPT.
      </p>
      <div>
        {GPTS.map((g, i) => (
          <div key={i} className="pi" style={{ "--ic": "#10a37f" } as React.CSSProperties}>
            <p className="t" style={{ fontSize: 16 }}>
              {g.t}
            </p>
            <button className="btn" type="button" style={{ margin: "6px 0" }} onClick={(e) => copy(i, e.currentTarget.parentElement?.querySelector("pre") ?? null)}>
              {done[i] ?? "Copy command"}
            </button>
            <ServerSearch ask={{ gpt: i }} results={resultsFor(runs, g.t)} />
            <pre style={{ whiteSpace: "pre-wrap", fontFamily: "inherit", fontSize: 13, maxHeight: 260, overflow: "auto", background: "var(--ground)", borderRadius: 8, padding: 8, userSelect: "text", WebkitUserSelect: "text" }}>{g.x}</pre>
          </div>
        ))}
      </div>
    </>
  );
}

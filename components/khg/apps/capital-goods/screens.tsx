"use client";

import { Badge } from "@/components/ui/badge";
import { useState, type ReactNode } from "react";
import { BASE, RFQ, compare, norm, rfqSent, type BaseRow, type Vendor } from "@/lib/khg/apps/capital-goods";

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
                      <Badge tone="accent">RFQ: {r}</Badge>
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

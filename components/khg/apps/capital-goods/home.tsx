"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  CALL_LIST_HREF,
  ITEMS,
  RFQD,
  SPEC,
  dband,
  homeStats,
  isStopped,
  isThread,
  repliedAfter,
  replyText,
  replyWhen,
  rfqIcon,
  rowsOfItem,
  type CStat,
  type CallList,
  type CapData,
  type DBand,
  type Vendor,
} from "@/lib/khg/apps/capital-goods";
import { offTitle, useKhgPerms } from "../perms";
import { dropPendingQuery, undoDropPendingQuery } from "./actions-pending";
import { setCallListSwitch } from "./actions-vendor";
import { MailLink, SiteLine, cssVar } from "./parts";

const Bar = ({ label, pct, n, color, o }: { label: string; pct: number; n: number; color?: string; o?: boolean }) => (
  <div className="bar">
    <span>{label}</span>
    <div className="track">
      <div className={o ? "fill o" : "fill"} style={{ width: `${pct}%`, ...(color ? { background: color } : {}) }} />
    </div>
    <b>{n}</b>
  </div>
);

const UL = { paddingLeft: 18, margin: "6px 0" } as const;

/**
 * "🗑️ Drop this query" / "↩️ Undo drop" of a vendor's query, by its Gmail thread id (MD only, checked again on the
 * server): the vendor's status and the matching "Vendor asked us" pending row change in one write. Others see the link
 * switched off. A mail with no thread id cannot be dropped from here (rows are found by key, never by row number).
 */
function DropLink({ thread, undo, color, children }: { thread: string; undo?: boolean; color?: string; children: ReactNode }) {
  const perms = useKhgPerms();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const keyed = !!thread && !thread.startsWith("row");
  const off = !perms.md || !keyed;
  const go = async () => {
    if (off || busy) return;
    setBusy(true);
    setMsg("");
    const r = await (undo ? undoDropPendingQuery : dropPendingQuery)({ actionId: crypto.randomUUID(), threadId: thread }).catch(() => null);
    setBusy(false);
    if (!r?.ok) return setMsg(` ⚠️ ${r?.message ?? "Not saved. Try again."}`);
    router.refresh();
  };
  return (
    <>
      <a
        href="#"
        aria-disabled={off || busy}
        title={!keyed ? "This mail has no Gmail thread ID, so it cannot be changed from here" : offTitle(perms, true)}
        style={{ color, cursor: off ? "not-allowed" : "pointer" }}
        onClick={(e) => {
          e.preventDefault();
          void go();
        }}
      >
        {busy ? "Saving…" : children}
      </a>
      {msg && <span style={{ color: "#b3261e" }}>{msg}</span>}
    </>
  );
}

/** A vendor's name, when it replied, the start of its reply and its links (the query lists of an RFQ tile). */
function ReplyItem({ v, cut, onOpen, children }: { v: Vendor; cut: number; onOpen: (v: Vendor) => void; children?: ReactNode }) {
  return (
    <li style={{ marginBottom: 8 }}>
      <b>{v.name}</b> <span className="m">{replyWhen(v.reply)}</span>
      <br />
      <span className="m">{replyText(v.reply).slice(0, cut)}</span>
      <br />
      {isThread(v.key) && (
        <>
          <MailLink k={v.key}>✉️ Open mail</MailLink> ·{" "}
        </>
      )}
      <a
        href="#"
        className="openv"
        onClick={(e) => {
          e.preventDefault();
          onOpen(v);
        }}
      >
        Open vendor
      </a>
      {children}
    </li>
  );
}

/**
 * The Alerts and Stop switch box: the call list job, its switch and the alerts. The switch is the MD's alone (checked
 * again on the server): it asks first, as in the app, then writes CALLLIST 'Control' and a row in App – Alerts.
 */
export function CallListBox({ cl }: { cl: CallList }) {
  const st = isStopped(cl.sw);
  const off = offTitle(useKhgPerms(), true);
  const router = useRouter();
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  async function change() {
    setBusy(true);
    const r = await setCallListSwitch({ actionId: crypto.randomUUID(), shown: cl.sw }).catch(() => null);
    setBusy(false);
    setAsk(false);
    if (!r || !r.ok) return setMsg(r?.reason === "stale" ? r.message : `⚠️ Could not change the switch. Only Deepak ji can change it.${r ? ` (${r.message})` : ""}`);
    setMsg("");
    router.refresh();
  }
  return (
    <div style={{ background: "#fff", border: "1px solid #e2e5ea", borderRadius: 12, padding: 14, margin: "10px 0" }}>
      <h3 style={{ margin: "0 0 6px" }}>📞 Call list job: {st ? "⛔ STOPPED" : "✅ Running"}</h3>
      <p className="sub">
        {cl.info}
        {cl.on ? ` · switch last changed ${cl.on} by ${cl.by}` : ""}
      </p>
      <div className="row" style={{ margin: "8px 0" }}>
        <button className={st ? "btn" : "btn g"} type="button" disabled={!!off || busy} title={off} onClick={() => setAsk(true)}>
          {st ? "▶️ Restart the job" : "⛔ Stop the job"}
        </button>
        <a className="btn g" href={CALL_LIST_HREF}>
          Open call list
        </a>
      </div>
      {ask && !off && (
        <div className="pdef" style={{ margin: "10px 0", borderLeft: `6px solid ${st ? "#15803d" : "#b91c1c"}` }}>
          <b>{st ? "Restart the call list job?" : "Stop the call list job?"}</b>
          <p className="sub" style={{ color: "var(--ink)" }}>
            <b>This {st ? "restarts" : "stops"}:</b> the daily 9 AM list refresh · copying of call results to the master sheet · any future automatic WhatsApp or mail sends from the call list.
          </p>
          <p className="sub" style={{ color: "var(--ink)" }}>
            <b>This does not {st ? "change" : "stop"}:</b> the purchase team opening the call list and logging calls · mails already sent · the master vendor sheet · this app.
          </p>
          <div className="row" style={{ margin: "6px 0 0" }}>
            <button className="btn" type="button" disabled={busy} onClick={change}>
              {st ? "Yes, restart" : "Yes, stop"}
            </button>
            <button className="btn g" type="button" disabled={busy} onClick={() => setAsk(false)}>
              Cancel
            </button>
          </div>
        </div>
      )}
      <p className="sub">{msg}</p>
      <h3 style={{ margin: "12px 0 6px" }}>🔔 Alerts · newest first</h3>
      {cl.al.length ? (
        cl.al.slice(0, 40).map((r, i) => (
          <div key={i} className="sub" style={{ color: "var(--ink)", padding: "6px 0", borderTop: "1px solid #eef0f3" }}>
            <b>{r.type}</b> · {r.time}
            <br />
            {r.alert}
          </div>
        ))
      ) : (
        <p className="empty">No alerts yet.</p>
      )}
    </div>
  );
}

type Props = {
  data: CapData;
  hfil: string;
  setHfil: (v: string) => void;
  /** See vendors of an RFQ, optionally only one status. */
  onVendors: (rfq: string, status: string) => void;
  onCompare: (rfq: string) => void;
  onOpen: (v: Vendor) => void;
  /** "See list" of a service-vendor tile: its index in ITEMS. */
  onItem: (i: number) => void;
};

/** Home below the app tiles: the KPI row, the item filter, one tile per RFQ and one per service-vendor list. */
export function Home({ data, hfil, setHfil, onVendors, onCompare, onOpen, onItem }: Props) {
  const { vendors, pending, intro, tabs } = data;
  const { g, remd, tot, open } = homeStats(vendors, pending);
  const keys = Object.keys(g);
  const filters: [string, string][] = [["", "All items"], ...keys.map((k): [string, string] => [k, k]), ["_q", "Queries due"], ["_o", "With offers"]];
  const of = (k: string, st: string) => vendors.filter((v) => v.rfq === k && v.st === st);
  return (
    <>
      <div className="big" id="kpi">
        <div className="hot">
          <strong>{tot.o}</strong>offers in hand
        </div>
        <div>
          <strong>{tot.q}</strong>vendor queries to answer
        </div>
        <div>
          <strong>{open}</strong>pending items open
        </div>
        <div>
          <strong>
            {intro.r}/{intro.n}
          </strong>
          intro mail replies
        </div>
      </div>
      <div className="seg" id="hf" role="group" aria-label="Filter items">
        {filters.map(([v, l]) => (
          <button key={v} type="button" aria-pressed={hfil === v} onClick={() => setHfil(v)}>
            {l}
          </button>
        ))}
      </div>
      <div id="rfqs">
        {keys
          .filter((k) => !hfil || (hfil === "_q" ? g[k].q > 0 : hfil === "_o" ? g[k].o > 0 : k === hfil))
          .map((k) => {
            const x = g[k],
              sp = SPEC[k],
              ri = rfqIcon(k),
              rm = remd[k];
            const w = (n: number) => (x.s ? Math.round((n / x.s) * 100) : 0);
            const after = repliedAfter(vendors, k, rm);
            return (
              <div key={k} className="rfq" style={cssVar("--tc", ri[1])}>
                <h2>
                  <span className="ric">{ri[0]}</span>
                  {k}
                </h2>
                <SiteLine k={k} />
                <p>{RFQD[k]}</p>
                {x.ns > 0 && (
                  <p className="m" style={{ color: "#b3261e", fontWeight: 600 }}>
                    📭 RFQ not sent yet / not to be sent: {x.ns} vendors
                  </p>
                )}
                <div className="scale">
                  <Bar label="Mailed" pct={100} n={x.s} />
                  {rm ? (
                    <>
                      <Bar label="Reminded" pct={w(rm.n)} n={rm.n} color="#e8a33d" />
                      <p className="m" style={{ margin: "-2px 0 4px" }}>
                        Reminder 1 mailed{rm.d ? " " + rm.d : ""} to {rm.n} vendors with no reply · still no reply: {x.s - x.r}
                      </p>
                    </>
                  ) : (
                    <p className="m" style={{ margin: "-2px 0 4px" }}>
                      Sent {sp?.sent || ""} · no reply yet: {x.s - x.r}
                    </p>
                  )}
                  {after && (
                    <details className="pdef" style={{ margin: "4px 0 8px" }}>
                      <summary>
                        <b>↩️ Replied after reminder: {after.length}</b>
                      </summary>
                      {after.length ? (
                        <ul style={UL}>
                          {after.map((v) => (
                            <ReplyItem key={v.key} v={v} cut={220} onOpen={onOpen} />
                          ))}
                        </ul>
                      ) : (
                        <p className="m">No reply yet after the reminder.</p>
                      )}
                    </details>
                  )}
                  <Bar label="Replied" pct={w(x.r)} n={x.r} />
                  <Bar label="Offers" pct={w(x.o)} n={x.o} o />
                </div>
                {sp && (
                  <details className="spec">
                    <summary>RFQ sent: what we asked</summary>
                    <p className="m">
                      <b>{sp.subj}</b>
                      <br />
                      Sent {sp.sent} from purchase3, contact Avirup Bhattacharjee
                    </p>
                    <ul>
                      {sp.items.map((i) => (
                        <li key={i}>{i}</li>
                      ))}
                    </ul>
                    <p className="m">{sp.note}</p>
                  </details>
                )}
                <div className="row" style={{ marginTop: 12 }}>
                  <button className="btn g" type="button" onClick={() => onVendors(k, "")}>
                    See vendors
                  </button>
                  <button className="btn" type="button" onClick={() => onCompare(k)}>
                    Compare offers
                  </button>
                  {x.q > 0 && (
                    <button type="button" className="chip due" style={{ border: 0, cursor: "pointer", font: "inherit" }} onClick={() => onVendors(k, "Query – our reply due")}>
                      ❓ {x.q} queries to answer – open list
                    </button>
                  )}
                </div>
                {x.q > 0 && (
                  <details className="pdef" style={{ marginTop: 8 }}>
                    <summary>
                      <b>❓ Vendor queries we must answer ({x.q})</b>
                    </summary>
                    <ul style={UL}>
                      {of(k, "Query – our reply due").map((v) => (
                        <ReplyItem key={v.key} v={v} cut={260} onOpen={onOpen}>
                          {" "}
                          · <DropLink thread={v.key} color="#b3261e">🗑️ Drop this query</DropLink>
                        </ReplyItem>
                      ))}
                    </ul>
                    <p className="m">Our answers are drafted under Pending → 💬 Vendor asked us – we must reply.</p>
                  </details>
                )}
                {x.qa > 0 && (
                  <details className="pdef" style={{ marginTop: 8 }}>
                    <summary>✅ Queries answered ({x.qa})</summary>
                    <ul style={UL}>
                      {of(k, "Answered – reply sent").map((v) => (
                        <li key={v.key} style={{ marginBottom: 6 }}>
                          <b>{v.name}</b> · reply mailed
                          {isThread(v.key) && (
                            <>
                              {" "}
                              · <MailLink k={v.key}>✉️ Open mail</MailLink>
                            </>
                          )}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
                {x.qd > 0 && (
                  <details className="pdef" style={{ marginTop: 8 }}>
                    <summary>🗑️ Dropped queries ({x.qd})</summary>
                    <ul style={UL}>
                      {of(k, "Query dropped").map((v) => (
                        <li key={v.key} style={{ marginBottom: 6 }}>
                          <b>{v.name}</b> · <DropLink thread={v.key} undo>↩️ Undo drop</DropLink>
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </div>
            );
          })}
        {!hfil &&
          ITEMS.map((it, i) => {
            if (!it.cs) return null;
            const r = rowsOfItem(tabs, it) || [];
            const c: Record<CStat, number> = { mail: 0, wa: 0, ph: 0, no: 0 };
            for (const x of r) c[x.cs]++;
            const n = r.length,
              w = (v: number) => (n ? Math.round((v / n) * 100) : 0);
            const d: Record<DBand, number> = { d50: 0, d100: 0, d300: 0, dfar: 0, dunk: 0 };
            if (it.dist) for (const x of r) d[dband(x)]++;
            return (
              <div key={it.n} className="rfq" style={cssVar("--tc", it.c ?? "var(--acc)")}>
                <h2>
                  <span className="ric">{it.ic}</span>
                  {it.n}
                </h2>
                <SiteLine k={it.n} />
                <p>{it.d ? it.d : (it.t === "Extruder Service Engineers" ? "Individual engineers who can come and assemble / repair our CCV extruder" : "Firms for extruder assembly, repair, screw barrel, gearbox and motor work") + " · intro mail sent 13-Dec"}</p>
                <div className="scale">
                  <Bar label="In list" pct={w(n)} n={n} />
                  <Bar label="Mailed" pct={w(c.mail)} n={c.mail} color="#1f8a4c" />
                  <Bar label="WhatsApp" pct={w(c.wa)} n={c.wa} color="#128c7e" />
                  <Bar label="Phone only" pct={w(c.ph)} n={c.ph} color="#e8a33d" />
                  <Bar label="No contact" pct={w(c.no)} n={c.no} color="#8a8f98" />
                  {it.dist && (
                    <>
                      <p className="m" style={{ margin: "8px 0 4px" }}>
                        <b>Distance from Kharagpur</b>
                      </p>
                      <Bar label="≤ 50 km" pct={w(d.d50)} n={d.d50} color="#1f8a4c" />
                      <Bar label="51–100 km" pct={w(d.d100)} n={d.d100} color="#7cb342" />
                      <Bar label="101–300 km" pct={w(d.d300)} n={d.d300} color="#e8a33d" />
                      <Bar label="Over 300 km" pct={w(d.dfar)} n={d.dfar} color="#c62828" />
                      <Bar label="Not known" pct={w(d.dunk)} n={d.dunk} color="#8a8f98" />
                    </>
                  )}
                </div>
                <p className="m" style={{ margin: "6px 0 0" }} />
                <div className="row" style={{ marginTop: 12 }}>
                  <button className="btn g" type="button" onClick={() => onItem(i)}>
                    See list
                  </button>
                </div>
              </div>
            );
          })}
      </div>
    </>
  );
}

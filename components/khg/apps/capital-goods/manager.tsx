"use client";

// Capital goods purchase – the Purchase manager page (claude.ai app, version of 17-Dec-26): what the daily manager did
// (n8n for fixed checks, Claude for judgment, 9:30 AM and 3 PM IST), what waits for the MD's Yes, the results of the
// automatic vendor search (its prompts stay in the backend: lib/khg/search-plan.ts, app/api/jobs/khg-search),
// new vendors, a new requirement, the questions answered and every run. Shows the sheet's rows; the MD's buttons write
// one cell or row each (actions-manager.ts) and send nothing.
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { AlertTriangle, CheckCircle2, Globe, ClipboardCopy, Compass, FilePlus2, Hand, MessageSquareReply, UserPlus } from "lucide-react";
import { SITES, VENDOR_TABS } from "@/lib/khg/apps/capital-goods";
import { MATCH, RESULT_RUN, byOf, isPrompt, missedOf, needsMd, plain, runsOf, waitingOf, type MgrData, type Match, type Run } from "@/lib/khg/apps/purchase-manager";
import { searchQueue } from "@/lib/khg/search-plan";
import type { WriteResult } from "@/lib/khg/write";
import { offTitle, useKhgPerms } from "../perms";
import { saveMdAnswer, saveNewRequirement } from "./actions-manager";
import { cssVar } from "./parts";

type Sec = "wait" | "miss" | "results" | "newv" | "nr" | "ans" | "runs";

/** The 14 daily steps (the source's list). */
const STEPS = [
  "Read all new vendor mails on every RFQ",
  "Sort them: offer, question, will respond, catalogue, regret, intro, bounce",
  "Act on yesterday's call results",
  "Enter offers and prices in Compare",
  "Draft tailored answers to vendor questions",
  "Study catalogues: not our product, or ask for a quote",
  "Find new contacts for bounced mails",
  "Set reminder dates for \"will respond\" vendors",
  "Send reminder mails that are due (the only thing sent alone)",
  "Bring back drafts still waiting for your word; check sent mails really went",
  "Coverage: every RFQ has a tile, no vendor blank, suppliers out of installer lists, offer due dates flagged",
  "Count per card: mailed, replied, bounced, silent, offers, open questions",
  "One line on top: how many things need you today",
  "Then one item at a time: questions, drafts to send, decisions",
];

async function act(fn: (actionId: string) => Promise<WriteResult>): Promise<WriteResult> {
  try {
    return await fn(crypto.randomUUID());
  } catch {
    return { ok: false, reason: "failed", message: "Could not save – please try again." };
  }
}
const keyOf = (r: Run) => ({ at: r.at, run: r.run, step: r.step });
const MORE = 5;

/** A long list shows its first five; "Show all" opens the rest. */
function More<T>({ items, render }: { items: readonly T[]; render: (x: T, i: number) => ReactNode }) {
  const [all, setAll] = useState(false);
  const shown = all ? items : items.slice(0, MORE);
  return (
    <>
      {shown.map(render)}
      {items.length > MORE && (
        <button className="btn g" type="button" style={{ marginTop: 6 }} onClick={() => setAll(!all)}>
          {all ? "Show fewer" : `Show all ${items.length}`}
        </button>
      )}
    </>
  );
}

/** One manager row as a card; a row that needs the MD gets Yes / No / My answer. */
function RunCard({ r }: { r: Run }) {
  const perms = useKhgPerms();
  const router = useRouter();
  const [txt, setTxt] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const n = needsMd(r);
  const ask = n || (/^MD/i.test(r.md) && /^yes/i.test(r.needs));
  const send = async (kind: "yes" | "no" | "save") => {
    if (kind === "save" && !txt.trim()) return setMsg("Type your answer first, then tap Save.");
    setBusy(true);
    setMsg("Saving…");
    const res = await act((actionId) => saveMdAnswer({ actionId, key: keyOf(r), kind, text: txt, shown: r.md }));
    setBusy(false);
    if (!res.ok) return setMsg(res.message);
    setTxt("");
    setMsg("Saved. The manager acts on it at the next run (9:30 AM / 3 PM).");
    router.refresh();
  };
  const by = byOf(r);
  return (
    <div className="cc" style={cssVar("--ic", n ? "#ff4f00" : "#1f8a4c", { alignItems: "flex-start" })}>
      <span className="pic">{n ? <Hand aria-hidden size={20} /> : <CheckCircle2 aria-hidden size={20} />}</span>
      <div className="cb">
        <div className="ct">
          {plain(r.step)}
          {by && (
            <span className="chip" style={{ marginLeft: 8, fontSize: 12 }}>
              {by}
            </span>
          )}
        </div>
        {r.checked && <div style={{ fontSize: 13, color: "var(--mute)" }}>{plain(r.checked)}</div>}
        {r.result && (
          <div style={{ fontSize: 14, marginTop: 4 }}>
            <b>Found:</b> {plain(r.result)}
          </div>
        )}
        {r.action && (
          <div style={{ fontSize: 14, whiteSpace: "pre-wrap" }}>
            <b>Done:</b> {plain(r.action)}
          </div>
        )}
        {r.md && (
          <div style={{ fontSize: 13, color: "#b45309", marginTop: 4, fontWeight: 600 }}>
            {/^MD/i.test(r.md) ? "Your answer: " : ""}
            {plain(r.md)}
          </div>
        )}
        {/^https:\/\//.test(r.link) && (
          <a href={r.link} target="_blank" rel="noopener" style={{ fontSize: 13 }}>
            Open
          </a>
        )}
        {ask && (
          <>
            <div className="row" style={{ gap: 6, marginTop: 8, flexWrap: "wrap" }}>
              <button className="btn" type="button" disabled={!perms.md || busy} title={offTitle(perms, true)} onClick={() => send("yes")}>
                Yes, go ahead
              </button>
              <button className="btn g" type="button" disabled={!perms.md || busy} title={offTitle(perms, true)} onClick={() => send("no")}>
                No
              </button>
            </div>
            <label className="sub" style={{ display: "block", marginTop: 8, fontSize: 13 }}>
              My answer (optional – type and tap Save, or type and tap Yes / No to send both)
              <textarea value={txt} onChange={(e) => setTxt(e.target.value)} placeholder="Type your answer here" readOnly={!perms.md} />
            </label>
            <div className="row" style={{ marginTop: 6 }}>
              <button className="btn" type="button" disabled={!perms.md || busy} title={offTitle(perms, true)} onClick={() => send("save")}>
                Save my answer
              </button>
            </div>
          </>
        )}
        {msg && (
          <p className="m" role="status" style={{ fontSize: 13, margin: "4px 0 0" }}>
            {msg}
          </p>
        )}
      </div>
    </div>
  );
}

/** One answer of the automatic search: what it was for, when, and the table (Copy for the sheet). */
function ResultCard({ r, open }: { r: Run; open: boolean }) {
  const [msg, setMsg] = useState("");
  const title = r.step.replace(/^Result – /, "").replace(/^Requirement – /, "New requirement: ");
  const tabs = (r.action.match(/^Vendor tabs: (.+)$/m) || [])[1];
  const text = r.action.replace(/^Vendor tabs: .+\n\n/, "");
  const found = (text.match(/Found:[^\n]*|(?:New|Checked):[^\n]*$/m) || [])[0];
  return (
    <details className="pdef" style={{ margin: "8px 0", borderLeft: "5px solid #1f8a4c" }} open={open}>
      <summary>
        <b>{title}</b> <span className="m">{r.at}</span>
        {found && <span className="m"> · {found}</span>}
      </summary>
      <p className="m" style={{ margin: "6px 0" }}>
        {plain(r.checked)}
        {tabs ? ` · vendor tabs: ${tabs}` : ""} · the manager checks the sources and adds the new vendors to the vendor sheet.
      </p>
      <div className="row" style={{ gap: 8, alignItems: "center" }}>
        <button
          className="btn g"
          type="button"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(text);
              setMsg("Copied");
            } catch {
              setMsg("Select the text below and copy it");
            }
          }}
        >
          <ClipboardCopy aria-hidden size={14} style={{ verticalAlign: "-2px", marginRight: 4 }} />
          Copy result
        </button>
        {msg && <span className="m">{msg}</span>}
      </div>
      <pre style={{ whiteSpace: "pre-wrap", fontFamily: "inherit", fontSize: 13, maxHeight: 460, overflow: "auto", margin: "6px 0 0", userSelect: "text", WebkitUserSelect: "text" }}>{text}</pre>
    </details>
  );
}

/** New requirement: saved as a row; it gets its own card on Home. */
function NewReqForm({ have }: { have: readonly string[] }) {
  const perms = useKhgPerms();
  const router = useRouter();
  const [f, setF] = useState({ item: "", spec: "", qty: "", sel: "", site2: "", by: "" });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<[string, boolean]>(["It gets its own card on Home. If the vendor list is thin, the website searches for vendors by itself and the result shows under Vendor search results. Nothing is sent without your word.", false]);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const save = async () => {
    const site = f.sel === "Other" ? f.site2.trim() : f.sel && f.site2.trim() ? `${f.sel} – ${f.site2.trim()}` : f.sel;
    if (!f.item.trim() || !site) return setMsg(["Please fill Item and Delivery site.", true]);
    if (have.some((x) => x.toLowerCase() === f.item.trim().toLowerCase())) return setMsg(["This item is already saved.", true]);
    setBusy(true);
    setMsg(["Saving…", false]);
    const res = await act((actionId) => saveNewRequirement({ actionId, item: f.item, spec: f.spec, qty: f.qty, site, by: f.by }));
    setBusy(false);
    if (!res.ok) return setMsg([res.message, true]);
    setF({ item: "", spec: "", qty: "", sel: "", site2: "", by: "" });
    setMsg(["Saved. Its card is on Home now.", false]);
    router.refresh();
  };
  const ro = !perms.md;
  return (
    <div style={{ display: "grid", gap: 6, padding: "6px 0" }}>
      <label className="sub">
        Item *
        <input value={f.item} onChange={set("item")} placeholder="e.g. 20 T hydraulic drum lifter" readOnly={ro} />
      </label>
      <label className="sub">
        Specs
        <textarea value={f.spec} onChange={set("spec")} placeholder="Size, capacity, power, standard, make preference…" readOnly={ro} />
      </label>
      <label className="sub">
        Quantity
        <input value={f.qty} onChange={set("qty")} placeholder="e.g. 2 Nos." readOnly={ro} />
      </label>
      <label className="sub">
        Delivery site *
        <select value={f.sel} onChange={set("sel")} disabled={ro}>
          {["", ...SITES, "Other"].map((o) => (
            <option key={o} value={o}>
              {o || "– choose –"}
            </option>
          ))}
        </select>
      </label>
      <input value={f.site2} onChange={set("site2")} placeholder="Other site / more detail (optional)" aria-label="Other site / more detail" readOnly={ro} />
      <label className="sub">
        Needed by (optional)
        <input value={f.by} onChange={set("by")} placeholder="e.g. end of January" readOnly={ro} />
      </label>
      <div className="row">
        <button className="btn" type="button" disabled={ro || busy} title={offTitle(perms, true)} onClick={save}>
          Save to sheet
        </button>
      </div>
      <p className="m" role="status" style={{ color: msg[1] ? "var(--bad)" : undefined }}>
        {msg[0]}
      </p>
    </div>
  );
}

export function Manager({ mgr }: { mgr: MgrData }) {
  const [sel, setSel] = useState<Sec>("wait");
  const [asel, setAsel] = useState<Match | "">("");
  const waiting = waitingOf(mgr.runs);
  const missed = missedOf(mgr.runs);
  const results = mgr.runs.filter((r) => r.run === RESULT_RUN).reverse();
  const queued = searchQueue(mgr, VENDOR_TABS).length;
  // prompt texts and search answers stay out of the runs list (the answers are under Search results)
  const runs = runsOf(mgr.runs.filter((r) => !isPrompt(r) && r.run !== RESULT_RUN));
  const last = runs[0];
  const S: [Sec, ReactNode, string, number | null, string][] = [
    ["wait", <Hand key="i" aria-hidden size={18} />, "Waiting for your Yes", waiting.length, "#ff4f00"],
    ["miss", <AlertTriangle key="i" aria-hidden size={18} />, "Missed + misses log", missed.length, "#b3261e"],
    ["results", <Globe key="i" aria-hidden size={18} />, "Vendor search results", results.length, "#7c3aed"],
    ["newv", <UserPlus key="i" aria-hidden size={18} />, "New vendors added", mgr.newVendors.reduce((a, d) => a + d.tabs.reduce((b, t) => b + t.rows.length, 0), 0), "#1f8a4c"],
    ["nr", <FilePlus2 key="i" aria-hidden size={18} />, "New requirement", null, "#0e7490"],
    ["ans", <MessageSquareReply key="i" aria-hidden size={18} />, "Questions answered", mgr.ours.length, "#64748b"],
    ["runs", <Compass key="i" aria-hidden size={18} />, "What the manager did (runs)", runs.length, "#455a64"],
  ];
  const ansOrder: Record<Match, number> = { red: 0, orange: 1, new: 2, green: 3 };
  const ours = [...mgr.ours].reverse().sort((a, b) => ansOrder[a.match] - ansOrder[b.match]);

  return (
    <div>
      <h2 style={{ margin: "0 0 4px", fontSize: 22, display: "flex", alignItems: "center", gap: 8 }}>
        <Compass aria-hidden size={22} />
        Purchase manager
      </h2>
      <p className="sub" style={{ marginBottom: 6 }}>
        Runs every day at 9:30 AM and 3 PM IST. n8n does the routine checks with fixed rules (no AI cost); Claude does only the judgment work on what n8n flags. Only reminder mails go out alone; everything else waits for you. Trial runs send nothing. Newest run on top.
      </p>
      <p className="m" style={{ marginBottom: 8 }}>
        {last ? `Last: ${last.run} · ${last.at} · ${last.rows.filter(needsMd).length} need you` : "No runs yet"}
      </p>
      <details className="pdef" style={{ marginBottom: 12 }}>
        <summary>
          <b>The 14 daily steps</b>
        </summary>
        <ol style={{ paddingLeft: 20, margin: "6px 0" }}>
          {STEPS.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
      </details>

      <div className="tiles" style={{ marginBottom: 12 }}>
        {S.map(([k, ic, l, n, c]) => (
          <button key={k} type="button" className={sel === k ? "tile it on" : "tile it"} style={cssVar("--tc", c, sel === k ? { outline: `3px solid ${c}` } : undefined)} aria-pressed={sel === k} onClick={() => setSel(k)}>
            <span className="ic">{ic}</span>
            <span className="tn">{n == null ? "+" : n}</span>
            <span className="tl">{l}</span>
          </button>
        ))}
      </div>

      {sel === "wait" &&
        (waiting.length ? (
          <div style={{ margin: "0 0 12px", padding: 12, borderRadius: 10, background: "#fff4e0", border: "2px solid #ff4f00" }}>
            <b style={{ color: "#c2410c", fontSize: 17 }}>Waiting for your Yes ({waiting.length})</b>
            <p className="m" style={{ margin: "4px 0 8px" }}>
              Drafts and questions from the manager. Nothing is sent until you tap Yes. To change a draft, type what to change under “My answer” and tap Save.
            </p>
            {waiting.map((r) => (
              <RunCard key={r.at + r.run + r.step} r={r} />
            ))}
          </div>
        ) : (
          <div className="pdef" style={{ borderLeft: "5px solid #1f8a4c" }}>
            Nothing is waiting for your Yes.
          </div>
        ))}

      {sel === "miss" && (
        <>
          {missed.length ? (
            <div style={{ margin: "0 0 12px", padding: 12, borderRadius: 10, background: "#fdecea", border: "2px solid #b3261e" }}>
              <b style={{ color: "#b3261e", fontSize: 16 }}>Missed ({missed.length}) – the manager found something it had not done</b>
              <More
                items={missed}
                render={(r) => (
                  <div key={r.at + r.step} style={{ marginTop: 8, fontSize: 14 }}>
                    <b>{plain(r.step).replace(/^Missed:?\s*/i, "")}</b> <span className="m">{r.at}</span>
                    <br />
                    {plain(r.result)}
                    {r.action && (
                      <>
                        <br />
                        <b>Action:</b> {plain(r.action)}
                      </>
                    )}
                  </div>
                )}
              />
            </div>
          ) : (
            <div className="pdef" style={{ borderLeft: "5px solid #1f8a4c" }}>
              Self-check: no missed quotes on any card at the last run.
            </div>
          )}
          {mgr.misses.length > 0 && (
            <details className="psec" open>
              <summary>Misses log ({mgr.misses.length}) – each miss you found, its cause and the check now run every time</summary>
              <More
                items={[...mgr.misses].reverse()}
                render={(r, i) => (
                  <div key={i} style={{ margin: "8px 0", padding: "8px 10px", borderRadius: 8, background: "#fff7ed", borderLeft: "5px solid #c2410c", fontSize: 14 }}>
                    <b>{r.card}</b> <span className="m">{r.found}</span>
                    <br />
                    <b>Missed:</b> {r.what}
                    <br />
                    <b>Cause:</b> {r.cause}
                    <br />
                    <b>Fix:</b> {r.fix}
                    <br />
                    <b>Checked every run:</b> {r.check}
                    {r.last && <span className="m"> · last: {r.last}</span>}
                  </div>
                )}
              />
            </details>
          )}
        </>
      )}

      {sel === "results" && (
        <div>
          <p className="m" style={{ margin: "0 0 8px" }}>
            The vendor searches run by themselves every hour from 9:45 AM to 5:45 PM: for each new requirement with a thin vendor list and each gap the manager finds, keywords pick the vendor tabs and the search runs on the web. Only the results come here. {queued ? `${queued} search${queued > 1 ? "es" : ""} waiting for the next run.` : "Nothing waiting."}
          </p>
          {results.length ? <More items={results} render={(r, i) => <ResultCard key={r.at + r.step} r={r} open={i === 0} />} /> : <p className="empty">No results yet. The first search runs at the next hour.</p>}
        </div>
      )}

      {sel === "newv" &&
        (mgr.newVendors.length ? (
          <More
            items={mgr.newVendors}
            render={(d, i) => {
              const tot = d.tabs.reduce((a, t) => a + t.rows.length, 0);
              return (
                <details key={d.day} className="pdef" style={{ marginBottom: 12, borderLeft: "5px solid #1f8a4c" }} open={i === 0}>
                  <summary>
                    <b>
                      New vendors added {d.day}: {tot}
                    </b>{" "}
                    <span className="m">{d.tabs.map((t) => `${t.tab} ${t.rows.length}`).join(" · ")}</span>
                  </summary>
                  {d.tabs.map((t) => {
                    const cc: Record<string, number> = {};
                    t.rows.forEach((x) => (cc[x.cn] = (cc[x.cn] || 0) + 1));
                    return (
                      <div key={t.tab}>
                        <p className="dh" style={{ margin: "10px 0 4px", fontWeight: 700 }}>
                          {t.tab} · {t.rows.length}{" "}
                          <span className="m">
                            ({Object.entries(cc)
                              .map(([c, n]) => `${c} ${n}`)
                              .join(" · ")}
                            )
                          </span>
                        </p>
                        <ul style={{ paddingLeft: 18, margin: "4px 0" }}>
                          <More
                            items={t.rows}
                            render={(x, j) => (
                              <li key={j} style={{ marginBottom: 6 }}>
                                <b>{x.n}</b>{" "}
                                <span className="m">
                                  {x.cn}
                                  {x.loc ? ` · ${x.loc}` : ""}
                                  {x.by ? ` · added by ${x.by}` : ""}
                                </span>
                                {x.m && (
                                  <>
                                    <br />
                                    <span className="m">{x.m.slice(0, 110)}</span>
                                  </>
                                )}
                              </li>
                            )}
                          />
                        </ul>
                      </div>
                    );
                  })}
                </details>
              );
            }}
          />
        ) : (
          <p className="empty">No vendor rows with an “Added on” date in the last 14 days.</p>
        ))}

      {sel === "nr" && (
        <div className="pdef">
          <b>New requirement – tell the manager</b>
          <NewReqForm have={mgr.nr.map((n) => n.item)} />
        </div>
      )}

      {sel === "ans" &&
        (ours.length ? (
          <div>
            <div className="tiles" style={{ margin: "0 0 10px" }}>
              {(["green", "orange", "red", "new"] as const).map((x) => (
                <button key={x} type="button" className={asel === x ? "tile it on" : "tile it"} style={cssVar("--tc", MATCH[x].c, { background: MATCH[x].bg, ...(asel === x ? { outline: `3px solid ${MATCH[x].c}` } : {}) })} aria-pressed={asel === x} onClick={() => setAsel(asel === x ? "" : x)}>
                  <span className="tn" style={{ color: MATCH[x].c }}>
                    {ours.filter((o) => o.match === x).length}
                  </span>
                  <span className="tl">{MATCH[x].t}</span>
                </button>
              ))}
            </div>
            {!asel && <p className="m">Tap a colour to see those answers.</p>}
            <More
              items={ours.filter((o) => o.match === asel)}
              render={(r, i) => (
                <div key={i} style={{ margin: "8px 0", padding: "8px 10px", borderRadius: 8, background: MATCH[r.match].bg, borderLeft: `5px solid ${MATCH[r.match].c}`, fontSize: 14 }}>
                  <b>{r.vendor}</b> <span className="m">{r.at}</span>
                  <br />
                  {r.asked && (
                    <>
                      <b>They asked:</b> {r.asked}
                      <br />
                    </>
                  )}
                  <b>We answered:</b> {r.answer || "–"}
                  <br />
                  <span style={{ color: MATCH[r.match].c, fontWeight: 600 }}>{MATCH[r.match].s}</span>
                  {r.basis && (
                    <>
                      <br />
                      <span className="m">{r.basis}</span>
                    </>
                  )}
                  {r.due && <span className="m"> · offer due {r.due}</span>}
                </div>
              )}
            />
          </div>
        ) : (
          <p className="empty">No answers sent yet.</p>
        ))}

      {sel === "runs" &&
        (runs.length ? (
          <More
            items={runs}
            render={(x, i) => {
              const N = x.rows.filter(needsMd),
                D = x.rows.filter((r) => !needsMd(r));
              return (
                <details key={x.at + x.run} className="psec" open={i === 0}>
                  <summary>
                    {x.run} · {x.at}
                    {x.trial && (
                      <span className="chip due" style={{ marginLeft: 8 }}>
                        TRIAL
                      </span>
                    )}
                  </summary>
                  <p className="need">{N.length ? `${N.length} thing${N.length > 1 ? "s" : ""} need${N.length > 1 ? "" : "s"} you – in “Waiting for your Yes”` : "Nothing needs you"}</p>
                  <details className="psec">
                    <summary>What the manager did ({D.length})</summary>
                    <More items={D} render={(r) => <RunCard key={r.at + r.run + r.step} r={r} />} />
                  </details>
                </details>
              );
            }}
          />
        ) : (
          <p className="empty">No runs yet. The manager runs at 9:30 AM and 3 PM once you say go.</p>
        ))}
    </div>
  );
}

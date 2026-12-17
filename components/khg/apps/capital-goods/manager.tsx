"use client";

// Capital goods purchase – the Purchase manager page (claude.ai app, version of 17-Dec-26): what the daily manager did
// (n8n for fixed checks, Claude for judgment, 9:30 AM and 3 PM IST), what waits for the MD's Yes, the prompts for any AI,
// new vendors, a new requirement, the questions answered and every run. Shows the sheet's rows; the MD's buttons write
// one cell or row each (actions-manager.ts) and send nothing.
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { AlertTriangle, Bot, CheckCircle2, ClipboardCopy, Compass, FilePlus2, Hand, MessageSquareReply, UserPlus } from "lucide-react";
import { SITES } from "@/lib/khg/apps/capital-goods";
import { AIS, MATCH, byOf, resultsFor, doneLine, missedOf, needsMd, plain, promptsOf, runsOf, waitingOf, type MgrData, type Match, type Prompt, type Run } from "@/lib/khg/apps/purchase-manager";
import type { WriteResult } from "@/lib/khg/write";
import { offTitle, useKhgPerms } from "../perms";
import { markPromptRan, saveMdAnswer, saveNewRequirement, setPromptCancel } from "./actions-manager";
import { cssVar } from "./parts";
import { ServerSearch } from "./server-search";

type Sec = "wait" | "miss" | "prompts" | "newv" | "nr" | "ans" | "runs";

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

/** A prompt for any AI: Copy, "Run done – <AI>", Cancel / Undo cancel. */
function PromptRow({ p, runs }: { p: Prompt; runs: readonly Run[] }) {
  const perms = useKhgPerms();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const c = p.state === 2 ? "#94a3b8" : p.verdict ? { g: "#1f8a4c", o: "#e8870e", r: "#b3261e" }[p.verdict.k] : "#7c3aed";
  const short = p.state === 2 ? (/^Old/i.test(p.md) ? "Old" : "Cancelled") : p.state === 1 ? (p.next && p.verdict?.k !== "g" ? `Next: ${p.next.length > 40 ? p.next.slice(0, 40) + "…" : p.next}` : "Done") : p.trialIn ? `Trial: ${p.trialIn}` : "Open";
  const run = async (fn: (actionId: string) => Promise<WriteResult>) => {
    setBusy(true);
    setMsg("Saving…");
    const res = await act(fn);
    setBusy(false);
    if (!res.ok) return setMsg(res.message);
    setMsg("");
    setAsk(false);
    router.refresh();
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(p.action);
      setMsg("Copied – now paste it in the AI");
    } catch {
      setMsg("Could not copy on this device – open “See the prompt” and copy it by hand.");
    }
  };
  return (
    <div className="pdef" style={{ borderLeft: `5px solid ${c}`, margin: "8px 0", opacity: p.state === 2 ? 0.75 : 1 }}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} style={{ all: "unset", cursor: "pointer", display: "block", width: "100%" }}>
        <b>{p.title}</b>{" "}
        <span className="chip" style={{ marginLeft: 6 }}>
          {short}
        </span>
        {p.counts && (
          <span className="m" style={{ marginLeft: 6 }}>
            {p.counts[0]} new vendors · {p.counts[1]} with email
          </span>
        )}
      </button>
      {open && (
        <div style={{ marginTop: 8 }}>
          {doneLine(p) && <p style={{ fontWeight: 700, color: "#14532d", background: "#dcfce7", borderRadius: 8, padding: "6px 8px", margin: "0 0 4px" }}>{doneLine(p)}</p>}
          {p.trialIn && <p style={{ fontWeight: 700, color: "#6d28d9", background: "#f3e8ff", borderRadius: 8, padding: "6px 8px", margin: "0 0 4px" }}>Trial: run in {p.trialIn} – we will compare its result with ChatGPT / Gemini</p>}
          {p.verdict && <p className="m" style={{ fontWeight: 700, color: c, margin: "4px 0" }}>{p.verdict.t}</p>}
          <p className="m">
            {plain(p.checked)}
            {p.checked ? " · " : ""}
            {p.at.split(" ")[0]}
          </p>
          <p style={{ fontSize: 13 }}>
            <b>Best run in:</b> {p.best}
          </p>
          <div className="row" style={{ gap: 6, flexWrap: "wrap", marginTop: 6 }}>
            <button className="btn" type="button" onClick={copy}>
              <ClipboardCopy aria-hidden size={14} style={{ verticalAlign: "-2px", marginRight: 4 }} />
              Copy prompt
            </button>
          </div>
          {p.state !== 2 && <ServerSearch ask={{ key: keyOf(p) }} results={resultsFor(runs, p.title)} />}
          <div className="row" style={{ gap: 6, flexWrap: "wrap", marginTop: 6 }}>
            <span className="m" style={{ alignSelf: "center" }}>
              Already run it?
            </span>
            {AIS.map((ai) => (
              <button key={ai} className="btn g" type="button" disabled={!perms.md || busy} title={offTitle(perms, true)} onClick={() => run((actionId) => markPromptRan({ actionId, key: keyOf(p), ai, shown: p.md }))}>
                Run done – {ai}
              </button>
            ))}
            {p.state === 2 ? (
              <button className="btn g" type="button" disabled={!perms.md || busy} title={offTitle(perms, true)} onClick={() => run((actionId) => setPromptCancel({ actionId, key: keyOf(p), undo: true }))}>
                Undo cancel
              </button>
            ) : ask ? (
              <span style={{ display: "inline-flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                <b style={{ color: "#b3261e" }}>Confirm cancel?</b>
                <button className="btn" type="button" style={{ background: "#b3261e" }} disabled={!perms.md || busy} onClick={() => run((actionId) => setPromptCancel({ actionId, key: keyOf(p), undo: false }))}>
                  Yes
                </button>
                <button className="btn g" type="button" onClick={() => setAsk(false)}>
                  No
                </button>
              </span>
            ) : (
              <button className="btn g" type="button" disabled={!perms.md} title={offTitle(perms, true)} style={{ color: "#b3261e", border: "2px solid #b3261e", fontWeight: 700 }} onClick={() => setAsk(true)}>
                Cancel prompt
              </button>
            )}
          </div>
          {p.state === 2 && <p className="m" style={{ color: "#64748b", fontWeight: 600 }}>Cancelled – the manager will not offer it again. Tap Undo cancel to bring it back.</p>}
          {msg && (
            <p className="m" role="status">
              {msg}
            </p>
          )}
          <details open style={{ fontSize: 13, marginTop: 4 }}>
            <summary>See the prompt</summary>
            <pre style={{ whiteSpace: "pre-wrap", fontFamily: "inherit" }}>{p.action}</pre>
          </details>
        </div>
      )}
    </div>
  );
}

/** New requirement: saved as a row; it gets its own card on Home. */
function NewReqForm({ have }: { have: readonly string[] }) {
  const perms = useKhgPerms();
  const router = useRouter();
  const [f, setF] = useState({ item: "", spec: "", qty: "", sel: "", site2: "", by: "" });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<[string, boolean]>(["It gets its own card on Home. The manager checks the vendor list first, then gives you an enquiry draft or a vendor-search prompt. Nothing is sent without your word.", false]);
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
  const prompts = promptsOf(mgr.runs);
  const runs = runsOf(mgr.runs);
  const last = runs[0];
  const S: [Sec, ReactNode, string, number | null, string][] = [
    ["wait", <Hand key="i" aria-hidden size={18} />, "Waiting for your Yes", waiting.length, "#ff4f00"],
    ["miss", <AlertTriangle key="i" aria-hidden size={18} />, "Missed + misses log", missed.length, "#b3261e"],
    ["prompts", <Bot key="i" aria-hidden size={18} />, "Prompts for AI", prompts.filter((p) => !p.state).length, "#7c3aed"],
    ["newv", <UserPlus key="i" aria-hidden size={18} />, "New vendors added", mgr.newVendors.reduce((a, d) => a + d.tabs.reduce((b, t) => b + t.rows.length, 0), 0), "#1f8a4c"],
    ["nr", <FilePlus2 key="i" aria-hidden size={18} />, "New requirement", null, "#0e7490"],
    ["ans", <MessageSquareReply key="i" aria-hidden size={18} />, "Questions answered", mgr.ours.length, "#64748b"],
    ["runs", <Compass key="i" aria-hidden size={18} />, "What the manager did (runs)", runs.length, "#455a64"],
  ];
  const groups: [string, Prompt[]][] = [
    ["Open", prompts.filter((p) => p.state === 0)],
    ["Done", prompts.filter((p) => p.state === 1)],
    ["Cancelled / Old", prompts.filter((p) => p.state === 2)],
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

      {sel === "prompts" &&
        (prompts.length ? (
          <div className="pdef" style={{ borderLeft: "5px solid #7c3aed" }}>
            <b>Prompts for AI ({prompts.length})</b> <span className="m">run it on the server here, or tap Copy and paste into ChatGPT, Gemini, DeepSeek, Perplexity or Manus. Each one fills the same vendor sheet and signs its rows.</span>
            {groups.map(([l, L]) =>
              L.length ? (
                <details key={l} className="psec" open={l === "Open"}>
                  <summary>
                    {l} ({L.length})
                  </summary>
                  {L.map((p) => (
                    <PromptRow key={p.at + p.run + p.step} p={p} runs={mgr.runs} />
                  ))}
                </details>
              ) : null,
            )}
          </div>
        ) : (
          <p className="empty">No prompts yet. The manager writes one when the vendor sheet has gaps.</p>
        ))}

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

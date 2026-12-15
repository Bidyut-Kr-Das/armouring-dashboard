"use client";

import { useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  CALLLIST_URL, RES, callView, evidenceText, isBad, loggedOf, shownPhone, stateLine, telHref, tels,
  type CallListData, type Due, type NotResponding, type ToVerify,
} from "@/lib/khg/apps/call-list";
import { ALREADY_TODAY, NO_NAME, dmy, inputRefusal } from "@/lib/khg/links-calls";
import { offTitle, useKhgPerms } from "../perms";
import { saveCallResult } from "./actions";

type Tab = "v1" | "v2" | "v3";
const WHO_KEY = "cl_who";
/** What a card needs to save its result: the typed "Your name", and where the result message goes. */
type Saving = { who: () => string; focusWho: () => void; onSaved: (id: string, logged: string, message: string) => void };

/** The form under a chosen call result: its date / text, and "Save result" (rule L9: one row in the sheet tab "Call Log"). */
function ResultForm({ x, r, saving, onCancel }: { x: Due; r: (typeof RES)[number]; saving: Saving; onCancel: () => void }) {
  const perms = useKhgPerms();
  const [dt, setDt] = useState("");
  const [nt, setNt] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  // One action id per click; kept for the next click only when the outcome of this one is unknown (the call itself failed).
  const actionId = useRef("");

  async function save() {
    if (busy) return;
    const input = { result: r[0], date: r[2] === "date" ? dt : "", said: nt.trim(), who: saving.who() };
    const no = inputRefusal(input);
    if (no) {
      setErr(no);
      if (no === NO_NAME) saving.focusWho();
      return;
    }
    setBusy(true);
    setErr("");
    actionId.current ||= crypto.randomUUID();
    try {
      const out = await saveCallResult({ actionId: actionId.current, id: x.id, co: x.co, rfq: x.rfq, ...input });
      actionId.current = "";
      // Saved now, or the sheet already has it (a repeat, or this result logged today): the card leaves "to call" at once.
      if (out.ok || out.message === ALREADY_TODAY) {
        const logged = r[0] + (input.date ? ` – ${dmy(input.date)}` : "");
        saving.onSaved(x.id, logged, out.ok && !out.already ? `✓ Saved: ${x.co} – ${r[0]}. See the "Saved calls" tab.` : `✓ Already saved: ${x.co} – ${r[0]}. Nothing was written again.`);
        return;
      }
      setErr(out.reason === "refused" || out.reason === "stale" ? out.message : `Could not save to the sheet: ${out.message}`);
    } catch {
      setErr("Could not save to the sheet: no answer from the server. Press Save result again.");
    }
    setBusy(false);
  }

  return (
    <div className="form">
      {r[2] === "date" && <label className="sub">{r[3]}<br /><input type="date" value={dt} onChange={(e) => setDt(e.target.value)} /></label>}
      <label className="sub">
        {r[2] === "text" ? r[3] : "What the vendor said (optional)"}
        <br /><textarea rows={2} style={{ width: "100%" }} maxLength={1000} value={nt} onChange={(e) => setNt(e.target.value)} />
      </label>
      <p className="err">{err && `⚠️ ${err}`}</p>
      <div className="row" style={{ margin: 0 }}>
        <button className="btn" type="button" disabled={!perms.write || busy} title={offTitle(perms)} onClick={save}>{busy ? "Saving…" : "Save result"}</button>
        <button className="btn g" type="button" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}

/** One vendor to call: what to refer, what to say, and the call results. */
function Card({ x, logged, sel, open, saving, onPick, onCancel }: { x: Due; logged: string | undefined; sel: string | undefined; open: boolean; saving: Saving; onPick: (id: string, res: string) => void; onCancel: () => void }) {
  const d = logged !== undefined, T = tels(x.ph);
  const r = RES.find((z) => z[0] === sel);
  return (
    <div className={`card${d ? " done" : T.length ? "" : " nophone"}`}>
      <span className="tag">{x.rfq}</span>
      {x.days !== "" && <span className="tag">{x.days} days since last mail</span>}
      <h2>{x.co}</h2>
      {x.cp && <p className="sub">👤 {x.cp}</p>}
      <p className="why">{x.why}</p>
      {T.length > 0 && (
        <div className="ph">
          {T.map((t, i) => <a key={`${t}:${i}`} className="call" href={telHref(t)}>📞 {t}</a>)}
        </div>
      )}
      <div className="ref">
        <b>Refer to</b>Our mail of <strong>{x.first}</strong>
        {x.rem && <> and reminder of <strong>{x.rem}</strong></>}
        <br />Subject: <strong>{x.subj}</strong>
        <br />Sent to: {x.to} from purchase3@laserpowerinfra.com
      </div>
      <details>
        <summary>What to say</summary>
        <div className="say">{x.say}</div>
      </details>
      {x.lres && <p className="last">Last call {x.lon}: {x.lres}{x.prom ? ` · date given: ${x.prom}` : ""}</p>}
      {d ? (
        <p className="last" style={{ color: "var(--ok)", fontWeight: 700 }}>✓ Logged: {logged}</p>
      ) : (
        <>
          <div className="res">
            {RES.map(([n, i]) => (
              <button key={n} type="button" className={sel === n ? "sel" : ""} onClick={() => onPick(x.id, n)}>{i} {n}</button>
            ))}
          </div>
          {/* keyed by the result: choosing another result starts an empty form, as in the app */}
          {open && r && <ResultForm key={r[0]} x={x} r={r} saving={saving} onCancel={onCancel} />}
        </>
      )}
    </div>
  );
}

function NotRespondingCard({ x }: { x: NotResponding }) {
  return (
    <div className="card done">
      <span className="tag">{x.rfq}</span>
      <h2>{x.co}</h2>
      <p className="why">Not responding {x.n} times · last call {x.lon}</p>
      <p className="sub">📞 {shownPhone(x.ph)} · ✉️ {x.to} · first mail {x.first}</p>
    </div>
  );
}

/** A "To Verify" vendor. The source shows these as a table; no shared table is defined for this tab yet, so each is a card. */
function VerifyCard({ x }: { x: ToVerify }) {
  const bad = isBad(x);
  return (
    <div className="card">
      <span className="tag">{x.rfq}</span>
      <h2>{x.co}</h2>
      <p className="sub">{x.email}</p>
      <div className="ref">
        <b>Spooler</b>{x.spooler}
        <b>Take-up</b>{x.takeUp}
        <b>Pay-off</b>{x.payOff}
        <b>Evidence / check</b>{evidenceText(x)}
      </div>
      <p className="last" style={{ color: bad ? "var(--bad,#b71c1c)" : "inherit", fontWeight: bad ? 700 : 400 }}>{bad ? "🚫 " : "🔍 "}{x.why}</p>
    </div>
  );
}

/** The app's screens: To call, Saved calls, To verify. `saved` = the shared table of the call log. */
export function CallList({ data, saved }: { data: CallListData; saved: ReactNode }) {
  const router = useRouter();
  const [loading, refresh] = useTransition();
  const [tab, setTab] = useState<Tab>("v1");
  const [fil, setFil] = useState("");
  const [open, setOpen] = useState("");
  const [sel, setSel] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState("");
  // Results saved from this page: shown as called at once, without waiting for the sheet to be read again.
  const [done, setDone] = useState<Record<string, string>>({});
  const who = useRef<HTMLInputElement>(null);

  // "Your name" is kept on this device only, as in the app.
  useEffect(() => {
    if (who.current) who.current.value = localStorage.getItem(WHO_KEY) || "";
  }, []);

  const logged = useMemo(() => ({ ...loggedOf(data.log), ...done }), [data.log, done]);
  const v = useMemo(() => callView(data.due, logged, data.nrl, fil), [data.due, data.nrl, logged, fil]);
  const pick = (id: string, res: string) => {
    setSel((s) => ({ ...s, [id]: res }));
    setOpen(id);
  };
  // A saved result: the app's "✓ Saved" line, the form closed, and the lists read again from the sheet.
  const saving: Saving = {
    who: () => who.current?.value.trim() ?? "",
    focusWho: () => who.current?.focus(),
    onSaved: (id, text, message) => {
      setDone((d) => ({ ...d, [id]: text }));
      setMsg(message);
      setOpen("");
      refresh(() => router.refresh());
    },
  };
  const card = (x: Due, i: number) => <Card key={`${x.id}:${i}`} x={x} logged={Object.hasOwn(logged, x.id) ? logged[x.id] : undefined} sel={sel[x.id]} open={open === x.id} saving={saving} onPick={pick} onCancel={() => setOpen("")} />;
  const tabs: [Tab, string][] = [["v1", "📞 To call"], ["v2", `✅ Saved calls · ${data.log.length}`], ["v3", `🔍 To verify · ${data.tv.length}`]];

  return (
    <>
      <header>
        <h1>📞 Vendor call list</h1>
        <p className="sub">Vendors with no reply 2+ days after our enquiry mail or reminder. Call, refer to our mail, ask for the quotation, then tap the result.</p>
        <p className="sub" style={{ marginTop: 4 }}>
          📊 Linked sheet: <a href={CALLLIST_URL} target="_blank" rel="noopener">Purchase – Vendor Call List</a> (tabs Calls Due, Call Log, Not Responding)
        </p>
        <p className="state">{loading ? "Loading…" : msg || data.notice || stateLine(data.refreshed)}</p>
        <div className="row">
          <label htmlFor="khg-calllist-who" className="sub">Your name</label>
          <input id="khg-calllist-who" ref={who} placeholder="e.g. Avirup" style={{ flex: 1, minWidth: 160 }} onChange={(e) => localStorage.setItem(WHO_KEY, e.target.value.trim())} />
          <button className="btn g" type="button" onClick={() => { setMsg(""); refresh(() => router.refresh()); }}>↻ Refresh</button>
        </div>
      </header>
      <div className="main">
        <div className="tabs" role="tablist">
          {tabs.map(([k, label]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{label}</button>
          ))}
        </div>
        <div hidden={tab !== "v1"}>
          <div className="big">
            <div className="hot"><strong>{v.toCall}</strong>to call</div>
            <div><strong>{v.noPhone}</strong>no phone – find number</div>
            <div className="ok"><strong>{v.called}</strong>called (since last refresh)</div>
          </div>
          <div className="chips">
            {v.chips.map((c) => (
              <button key={c.key} type="button" className="chip" aria-pressed={fil === c.key} onClick={() => setFil(c.key)}>{c.label} · {c.count}</button>
            ))}
          </div>
          <div>
            {v.A.length ? v.A.map(card) : <p className="state">Nobody to call right now. 🎉</p>}
            {v.B.length > 0 && <><h3>No phone – find the number first · {v.B.length}</h3>{v.B.map(card)}</>}
            {v.C.length > 0 && <><h3>Called · {v.C.length}</h3>{v.C.map(card)}</>}
            {v.N.length > 0 && (
              <>
                <h3>🔕 Not responding (3 or more times) · {v.N.length}</h3>
                <p className="sub">Do not call these again. Deepak ji will decide on another contact for them.</p>
                {v.N.map((x, i) => <NotRespondingCard key={`${x.id}:${i}`} x={x} />)}
              </>
            )}
          </div>
        </div>
        <div hidden={tab !== "v2"}>
          <p className="sub" style={{ marginBottom: 8 }}>Every call result saved from this app (newest first), read from the sheet tab &quot;Call Log&quot;.</p>
          <div className="tw">{saved}</div>
        </div>
        <div hidden={tab !== "v3"}>
          <p className="sub" style={{ marginBottom: 8 }}>
            Vendors who got the Spooler or Caterpillar + Portal mail but are <b>not verified</b> as makers of that machine (sheet tab &quot;To Verify&quot;). They are kept off the call list. &quot;Not their item / trader&quot; = do not call. The rest: check the website first; once the master sheet marks them Yes / Verified they come back on the call list at the next 9 AM refresh.
          </p>
          <div>{data.tv.length ? data.tv.map((x, i) => <VerifyCard key={`${x.id}:${i}`} x={x} />) : <p className="state">Nothing to verify.</p>}</div>
        </div>
      </div>
    </>
  );
}

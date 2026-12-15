"use client";

import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  NS, PHASES, PS, ST, doneOf, filterActs, filterItems, filterNotes, filtersOf, gatesOf, gcClass, itemColour, linkedNotes, newNoteId,
  noteColour, noteCount, noteTagText, pctOf, phaseTag, ragClass, stClass, vendorsDiscussed,
  type Activity, type ExtruderData, type Item, type Note, type TabKey,
} from "@/lib/khg/apps/extruder-assembly";

/** Writes are not switched on in this pass (docs/khg-apps-rules.md): Save is shown as in the app, but disabled. */
const TASK2 = "Switched on after Puja's OK (Task 2)";

type Cur = { k: "A"; x: Activity } | { k: "I"; x: Item } | { k: "N"; x: Note | null };

/** The amber "n discussion notes" chip, or the dashed "Not discussed yet". */
function NoteTag({ notes, id }: { notes: readonly Note[]; id: string }) {
  const c = noteCount(notes, id);
  return c ? <span className="tag nt">{noteTagText(c)}</span> : <span className="tag nn">Not discussed yet</span>;
}

/** The app's tabs, gate bar, filter chips, search, cards and the bottom sheet of a card. */
export function Tracker({ data, message, today }: { data: ExtruderData; message: string; today: string }) {
  const { acts, items, notes, people } = data;
  const [tab, setTab] = useState<TabKey>("A");
  const [filt, setFilt] = useState("all");
  const [gsel, setGsel] = useState("");
  const [q, setQ] = useState("");
  const [cur, setCur] = useState<Cur | null>(null);
  const [loading, startLoad] = useTransition();
  const router = useRouter();
  const top = useRef<HTMLDivElement>(null);
  const dlg = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (cur && dlg.current && !dlg.current.open) dlg.current.showModal();
  }, [cur]);

  const pickTab = (t: TabKey) => {
    setTab(t);
    setFilt("all");
  };
  const gates = gatesOf(acts);

  let list: ReactNode;
  if (tab === "A") {
    const L = filterActs(acts, notes, { gate: gsel, filt, q });
    const sections = gates.map((g) => {
      const all = acts.filter((a) => a.gate === g), done = doneOf(all), sh = L.filter((a) => a.gate === g);
      if (!sh.length) return null;
      return (
        <section className="gate" key={g}>
          <h2>{g}</h2>
          <div className="prog"><i style={{ width: `${pctOf(done, all.length)}%` }} /></div>
          <div className="gmeta">{done} of {all.length} completed</div>
          {sh.map((a, i) => (
            <button type="button" className={`card ${ragClass(a.rag)}`} key={`${a.id}-${i}`} onClick={() => setCur({ k: "A", x: a })}>
              <div className="t"><span className="id">{a.id}</span>{a.activity}</div>
              <div className="s">
                <NoteTag notes={notes} id={a.id} />
                <span className={`tag ${stClass(a.status)}`}>{a.status || "Not Started"}</span>
                <span className={`tag ${gcClass(a.gateCheck)}`}>{a.gateCheck}</span>
                <span className="tag">{a.owner || "No owner"}</span>
                {a.plannedFinish && <span className="tag">Due {a.plannedFinish}</span>}
                {a.delayStatus === "Overdue" && <span className="tag st-Blocked">Overdue {a.daysDelay} d</span>}
              </div>
            </button>
          ))}
        </section>
      );
    });
    list = sections.some(Boolean) ? sections : <p className="empty">Nothing matches.</p>;
  } else if (tab === "N") {
    const L = filterNotes(notes, { filt, q });
    list = L.length ? (
      L.map((n, i) => {
        const s = n.status || "Discussed";
        return (
          <button type="button" className={`card ${noteColour(n.status)}`} key={`${n.id}-${i}`} onClick={() => setCur({ k: "N", x: n })}>
            <div className="t"><span className="id">{n.id}</span>{n.topic}</div>
            <div style={{ marginTop: 6 }}>{n.discussed}</div>
            <div className="s">
              <span className="tag">{s}</span>
              <span className="tag">{n.date}</span>
              {n.linked && <span className="tag">{n.linked}</span>}
              {n.owner && <span className="tag">{n.owner}</span>}
              {n.nextStep && <span className="tag">Next: {n.nextStep}</span>}
            </div>
          </button>
        );
      })
    ) : (
      <p className="empty">No notes yet.</p>
    );
  } else {
    const L = filterItems(items, notes, { filt, q });
    list = L.length ? (
      L.map((x, i) => {
        const s = x.status || "To check", ph = phaseTag(x.phase);
        return (
          <button type="button" className={`card ${itemColour(x.status)}`} key={`${x.id}-${i}`} onClick={() => setCur({ k: "I", x })}>
            <div className="t"><span className="id">{x.id}</span>{x.item}</div>
            <div className="s">
              <span className={`tag ${ph.cls}`}>{ph.text}</span>
              {vendorsDiscussed(notes, x.id) && <span className="tag vd">Vendors discussed</span>}
              <NoteTag notes={notes} id={x.id} />
              <span className="tag">{s}</span>
              {x.actual && <span className="tag">Have: {x.actual}</span>}
              <span className="tag">{x.owner || "No owner"}</span>
              {x.requiredBy && <span className="tag">Need by {x.requiredBy}</span>}
            </div>
          </button>
        );
      })
    ) : (
      <p className="empty">Nothing matches.</p>
    );
  }

  return (
    <>
      <div className="wrap" ref={top}>
        <div className="tabs">
          <button type="button" aria-pressed={tab === "A"} onClick={() => pickTab("A")}>Activities</button>
          <button type="button" aria-pressed={tab === "I"} onClick={() => pickTab("I")}>Items needed</button>
          <button type="button" aria-pressed={tab === "N"} onClick={() => pickTab("N")}>Notes</button>
        </div>
        <div className="gates" hidden={tab !== "A"}>
          <button
            type="button"
            aria-pressed={!gsel}
            onClick={() => {
              setGsel("");
              top.current?.closest(".khg-extruder")?.scrollIntoView({ block: "start" });
            }}
          >
            All<small>{doneOf(acts)}/{acts.length}</small>
          </button>
          {gates.map((g, i) => {
            const a = acts.filter((x) => x.gate === g);
            return (
              <button
                type="button"
                key={g}
                aria-pressed={gsel === g}
                title={g}
                onClick={() => {
                  setGsel(g);
                  top.current?.closest(".khg-extruder")?.scrollIntoView({ block: "start" });
                }}
              >
                Gate {i + 1}<small>{doneOf(a)}/{a.length} completed</small>
              </button>
            );
          })}
        </div>
        <div className="chips">
          {filtersOf(tab).map(([k, n]) => (
            <button type="button" key={k} aria-pressed={filt === k} onClick={() => (k === "new" ? setCur({ k: "N", x: null }) : setFilt(k))}>{n}</button>
          ))}
        </div>
        <div className="bar">
          <input type="search" placeholder="Search activity, item, owner" aria-label="Search" value={q} onChange={(e) => setQ(e.target.value)} />
          <button type="button" onClick={() => startLoad(() => router.refresh())}>Refresh</button>
        </div>
        <div id="msg">{loading ? "Loading from the tracker sheet…" : message}</div>
        <div>{list}</div>
      </div>
      <dialog ref={dlg} onClose={() => setCur(null)}>
        {cur && (
          <form method="dialog" onSubmit={(e) => e.preventDefault()}>
            {cur.k === "A" ? (
              <ActForm x={cur.x} notes={notes} people={people} today={today} />
            ) : cur.k === "I" ? (
              <ItemForm x={cur.x} notes={notes} people={people} />
            ) : (
              <NoteForm x={cur.x} count={notes.length} people={people} today={today} />
            )}
            <div className="df">
              <button type="button" onClick={() => dlg.current?.close()}>Cancel</button>
              <button type="submit" className="go" disabled title={TASK2}>Save</button>
            </div>
          </form>
        )}
      </dialog>
    </>
  );
}

function Head({ title, sub }: { title: string; sub: string }) {
  return (
    <div className="dh">
      <h3>{title}</h3>
      <p>{sub}</p>
    </div>
  );
}

/** A drop-down as the source builds it: a blank first choice shown as "—", then the list. */
function Sel({ id, opts, v }: { id: string; opts: readonly string[]; v: string }) {
  return (
    <select id={id} defaultValue={v}>
      {["", ...opts].map((o, i) => (
        <option key={`${o}-${i}`} value={o}>{o || "—"}</option>
      ))}
    </select>
  );
}

/** The responsible-person drop-down: the names of Responsible Person Master, plus the stored name when it is not one of them. */
function PplSel({ id, v, people }: { id: string; v: string; people: readonly string[] }) {
  const o = people.includes(v) || !v ? people : [v, ...people];
  return (
    <>
      <Sel id={id} opts={o} v={v} />
      {!people.length && <div className="info">No names yet. Add them in the sheet tab &quot;Responsible Person Master&quot;.</div>}
    </>
  );
}

/** A date as the sheet stores it (d-Mon-yy), shown as it is; not typed here in this read-only pass. */
function DateField({ id, label, v }: { id: string; label: string; v: string }) {
  return (
    <div>
      <label htmlFor={id}>{label}</label>
      <input id={id} type="text" readOnly value={v} />
    </div>
  );
}

/** The grey box of the discussion notes that name this activity / item. */
function Linked({ notes, id }: { notes: readonly Note[]; id: string }) {
  const L = linkedNotes(notes, id);
  if (!L.length) return null;
  return (
    <div className="info">
      <b>Discussion notes:</b>
      {L.map((n, i) => (
        <span key={`${n.id}-${i}`}><br />{n.id} · {n.status} · {n.discussed}</span>
      ))}
    </div>
  );
}

function ActForm({ x, notes, people, today }: { x: Activity; notes: readonly Note[]; people: readonly string[]; today: string }) {
  const [st, setSt] = useState(x.status || "Not Started");
  const [af, setAf] = useState(x.actualFinish);
  return (
    <>
      <Head title={`${x.id} · ${x.activity}`} sub={`${x.gate} · ${x.department}`} />
      <div className="db">
        <div className="info">
          <b>Next step:</b> {x.scope || "—"}<br /><b>Gate check:</b> {x.gateCheck}
          {x.dependsOn && <><br /><b>Depends on:</b> {x.dependsOn}</>}
        </div>
        <Linked notes={notes} id={x.id} />
        <label>Status</label>
        <div className="quick">
          {ST.map((s) => (
            <button
              type="button"
              key={s}
              aria-pressed={st === s}
              onClick={() => {
                setSt(s);
                if (s === "Completed" && !af) setAf(today);
              }}
            >
              {s}
            </button>
          ))}
        </div>
        <label htmlFor="f8">Responsible person</label>
        <PplSel id="f8" v={x.owner} people={people} />
        <div className="two">
          <DateField id="f12" label="Planned start" v={x.plannedStart} />
          <DateField id="f13" label="Planned finish" v={x.plannedFinish} />
        </div>
        <div className="two">
          <DateField id="f14" label="Actual start" v={x.actualStart} />
          <DateField id="f15" label="Actual finish" v={af} />
        </div>
        <label htmlFor="f21">Delay / blocker reason</label>
        <textarea id="f21" defaultValue={x.blocker} />
        <label htmlFor="f22">Next action</label>
        <textarea id="f22" defaultValue={x.nextAction} />
        <label htmlFor="f23">Target date for next action</label>
        <input id="f23" type="text" readOnly value={x.nextActionDate} />
        <label htmlFor="f25">Remarks</label>
        <textarea id="f25" defaultValue={x.remarks} />
      </div>
    </>
  );
}

function ItemForm({ x, notes, people }: { x: Item; notes: readonly Note[]; people: readonly string[] }) {
  return (
    <>
      <Head title={`${x.id} · ${x.item}`} sub={`For ${x.activityId} · need ${x.requiredQty} ${x.unit}`} />
      <div className="db">
        <div className="info"><b>Suggested (to confirm):</b> {x.suggested || "—"}</div>
        <Linked notes={notes} id={x.id} />
        <label htmlFor="g5">What we actually have</label>
        <textarea id="g5" defaultValue={x.actual} />
        <div className="two">
          <div>
            <label htmlFor="g8">Available qty</label>
            <input type="number" min={0} step="any" id="g8" defaultValue={x.availableQty} />
          </div>
          <DateField id="g11" label="Required by" v={x.requiredBy} />
        </div>
        <label htmlFor="g14">Phase</label>
        <Sel id="g14" opts={PHASES} v={x.phase || "Not decided"} />
        <label htmlFor="g10">Procurement status</label>
        <Sel id="g10" opts={PS} v={x.status} />
        <label htmlFor="g12">Responsible person</label>
        <PplSel id="g12" v={x.owner} people={people} />
        <label htmlFor="g13">Remarks / vendor</label>
        <textarea id="g13" defaultValue={x.remarks} />
      </div>
    </>
  );
}

/** A note, or (x = null) the new-note sheet of "+ Add note". */
function NoteForm({ x, count, people, today }: { x: Note | null; count: number; people: readonly string[]; today: string }) {
  const id = x ? x.id : newNoteId(count);
  return (
    <>
      <Head title={x ? `${x.id} · ${x.topic}` : `New note ${id}`} sub={x ? x.date : "Log a discussion point on this extruder"} />
      <div className="db">
        <div className="two">
          <DateField id="n1" label="Date" v={x?.date || today} />
          <div>
            <label htmlFor="n5">Status</label>
            <Sel id="n5" opts={NS} v={x?.status || "Discussed"} />
          </div>
        </div>
        <label htmlFor="n2">Topic</label>
        <input id="n2" defaultValue={x?.topic ?? ""} required />
        <label htmlFor="n3">Linked activity / item ID (e.g. G3-03, I07)</label>
        <input id="n3" defaultValue={x?.linked ?? ""} />
        <label htmlFor="n4">What was discussed / decided</label>
        <textarea id="n4" required defaultValue={x?.discussed ?? ""} />
        <label htmlFor="n6">Owner</label>
        <PplSel id="n6" v={x?.owner ?? ""} people={people} />
        <label htmlFor="n7">Next step</label>
        <textarea id="n7" defaultValue={x?.nextStep ?? ""} />
        <label htmlFor="n8">Source</label>
        <input id="n8" defaultValue={x?.source ?? ""} />
      </div>
    </>
  );
}

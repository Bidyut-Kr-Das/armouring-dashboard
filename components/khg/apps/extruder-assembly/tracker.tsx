"use client";

import { useEffect, useRef, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  NS, PHASES, PS, ST, doneOf, filterActs, filterItems, filterNotes, filtersOf, gatesOf, gcClass, itemColour, linkedNotes,
  noteColour, noteCount, noteTagText, pctOf, phaseTag, ragClass, stClass, vendorsDiscussed,
  type Activity, type ExtruderData, type Item, type Note, type TabKey,
} from "@/lib/khg/apps/extruder-assembly";
import { isoToSheet, nextNoteId, toISO, type ActFields, type ItemFields, type NoteFields } from "@/lib/khg/links-tracker";
import type { WriteResult } from "@/lib/khg/write";
import { offTitle, useKhgPerms } from "../perms";
import { addNote, saveActivity, saveItem, saveNote } from "./actions";

type Cur = { k: "A"; x: Activity } | { k: "I"; x: Item } | { k: "N"; x: Note | null };

const lf = (s: string) => s.replace(/\r\n?/g, "\n");

/**
 * What Save sends for the open card: the action and its input – the values the dialog opened on (`shown`, for the
 * stale check) and what the form holds now (`next`). A cell the person did not change keeps its stored text exactly,
 * so it is not written; a date goes as the sheet stores it (d-Mon-yy).
 */
function saveOf(cur: Cur, fd: FormData): { run: (input: unknown) => Promise<WriteResult>; input: object } {
  const s = (k: string) => String(fd.get(k) ?? "");
  const txt = (k: string, shown: string) => (lf(s(k)) === lf(shown) ? shown : s(k));
  const date = (k: string, shown: string) => (s(k) === toISO(shown) ? shown : isoToSheet(s(k)));
  // a drop-down / status button: the choice shown for a blank cell (`def`) is not a change; nor is "—" for a stored value that is not on the list
  const pick = (k: string, shown: string, opts: readonly string[], def = "") => (s(k) === (shown || def) || (!s(k) && !!shown && !opts.includes(shown)) ? shown : s(k));
  // a number box shows nothing for a stored value that is not a plain number: that is not a change either
  const num = (k: string, shown: string) => (!s(k) && !!shown && !/^\d+(\.\d+)?$/.test(shown) ? shown : s(k));
  if (cur.k === "A") {
    const x = cur.x;
    const shown: ActFields = { owner: x.owner, plannedStart: x.plannedStart, plannedFinish: x.plannedFinish, actualStart: x.actualStart, actualFinish: x.actualFinish, status: x.status, blocker: x.blocker, nextAction: x.nextAction, nextActionDate: x.nextActionDate, remarks: x.remarks };
    const next: ActFields = {
      owner: txt("owner", x.owner), plannedStart: date("plannedStart", x.plannedStart), plannedFinish: date("plannedFinish", x.plannedFinish),
      actualStart: date("actualStart", x.actualStart), actualFinish: date("actualFinish", x.actualFinish), status: pick("status", x.status, ST, "Not Started"),
      blocker: txt("blocker", x.blocker), nextAction: txt("nextAction", x.nextAction), nextActionDate: date("nextActionDate", x.nextActionDate), remarks: txt("remarks", x.remarks),
    };
    return { run: saveActivity, input: { id: x.id, shown, next } };
  }
  if (cur.k === "I") {
    const x = cur.x;
    const shown: ItemFields = { actual: x.actual, availableQty: x.availableQty, status: x.status, requiredBy: x.requiredBy, owner: x.owner, remarks: x.remarks, phase: x.phase };
    const next: ItemFields = {
      actual: txt("actual", x.actual), availableQty: num("availableQty", x.availableQty), status: pick("status", x.status, PS), requiredBy: date("requiredBy", x.requiredBy),
      owner: txt("owner", x.owner), remarks: txt("remarks", x.remarks), phase: pick("phase", x.phase, PHASES, "Not decided"),
    };
    return { run: saveItem, input: { id: x.id, shown, next } };
  }
  const x = cur.x;
  if (!x) {
    const next: NoteFields = { date: isoToSheet(s("date")), topic: s("topic"), linked: s("linked"), discussed: s("discussed"), status: s("status"), owner: s("owner"), nextStep: s("nextStep"), source: s("source") };
    return { run: addNote, input: { next } };
  }
  const shown: NoteFields = { date: x.date, topic: x.topic, linked: x.linked, discussed: x.discussed, status: x.status, owner: x.owner, nextStep: x.nextStep, source: x.source };
  const next: NoteFields = {
    date: date("date", x.date), topic: txt("topic", x.topic), linked: txt("linked", x.linked), discussed: txt("discussed", x.discussed), status: pick("status", x.status, NS, "Discussed"),
    owner: txt("owner", x.owner), nextStep: txt("nextStep", x.nextStep), source: txt("source", x.source),
  };
  return { run: saveNote, input: { id: x.id, shown, next } };
}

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
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [err, setErr] = useState("");
  const perms = useKhgPerms();
  const router = useRouter();
  const top = useRef<HTMLDivElement>(null);
  const dlg = useRef<HTMLDialogElement>(null);
  /** The action id of a Save that did not come back as saved: made once per click (crypto.randomUUID()), kept only when the
   *  very same Save is pressed again – a save that failed is then made, one whose answer was lost is not made twice. */
  const last = useRef<{ key: string; id: string } | null>(null);

  useEffect(() => {
    if (cur && dlg.current && !dlg.current.open) dlg.current.showModal();
  }, [cur]);

  const open = (c: Cur) => {
    setErr("");
    setCur(c);
  };
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!cur || saving || !perms.write) return;
    const { run, input } = saveOf(cur, new FormData(e.currentTarget));
    const key = JSON.stringify([cur.k, input]);
    if (last.current?.key !== key) last.current = { key, id: crypto.randomUUID() };
    setSaving(true);
    setErr("");
    try {
      const r = await run({ actionId: last.current.id, ...input });
      if (r.ok) {
        last.current = null; // saved: the next Save is a new action, even with the same values
        dlg.current?.close();
        setSaved(true);
        startLoad(() => router.refresh());
      } else setErr(r.message);
    } catch {
      setErr("Save failed (error). Nothing lost on the card; try again.");
    }
    setSaving(false);
  }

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
            <button type="button" className={`card ${ragClass(a.rag)}`} key={`${a.id}-${i}`} onClick={() => open({ k: "A", x: a })}>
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
          <button type="button" className={`card ${noteColour(n.status)}`} key={`${n.id}-${i}`} onClick={() => open({ k: "N", x: n })}>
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
          <button type="button" className={`card ${itemColour(x.status)}`} key={`${x.id}-${i}`} onClick={() => open({ k: "I", x })}>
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
            <button type="button" key={k} aria-pressed={filt === k} onClick={() => (k === "new" ? open({ k: "N", x: null }) : setFilt(k))}>{n}</button>
          ))}
        </div>
        <div className="bar">
          <input type="search" placeholder="Search activity, item, owner" aria-label="Search" value={q} onChange={(e) => setQ(e.target.value)} />
          <button
            type="button"
            onClick={() => {
              setSaved(false);
              startLoad(() => router.refresh());
            }}
          >
            Refresh
          </button>
        </div>
        <div id="msg">{loading ? "Loading from the tracker sheet…" : saved ? `${message} · saved` : message}</div>
        <div>{list}</div>
      </div>
      <dialog ref={dlg} onClose={() => setCur(null)}>
        {cur && (
          <form method="dialog" onSubmit={save}>
            {cur.k === "A" ? (
              <ActForm x={cur.x} notes={notes} people={people} today={today} />
            ) : cur.k === "I" ? (
              <ItemForm x={cur.x} notes={notes} people={people} />
            ) : (
              <NoteForm x={cur.x} newId={nextNoteId(notes.map((n) => n.id))} people={people} today={today} />
            )}
            {err && <div className="info" role="alert" style={{ margin: "0 16px 12px", color: "var(--red)" }}>{err}</div>}
            <div className="df">
              <button type="button" onClick={() => dlg.current?.close()}>Cancel</button>
              <button type="submit" className="go" disabled={!perms.write || saving} title={offTitle(perms)}>{saving ? "Saving…" : "Save"}</button>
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
function Sel({ id, name, opts, v }: { id: string; name: string; opts: readonly string[]; v: string }) {
  return (
    <select id={id} name={name} defaultValue={v}>
      {["", ...opts].map((o, i) => (
        <option key={`${o}-${i}`} value={o}>{o || "—"}</option>
      ))}
    </select>
  );
}

/** The responsible-person drop-down: the names of Responsible Person Master, plus the stored name when it is not one of them. */
function PplSel({ id, v, people }: { id: string; v: string; people: readonly string[] }) {
  const name = "owner";
  const o = people.includes(v) || !v ? people : [v, ...people];
  return (
    <>
      <Sel id={id} name={name} opts={o} v={v} />
      {!people.length && <div className="info">No names yet. Add them in the sheet tab &quot;Responsible Person Master&quot;.</div>}
    </>
  );
}

/** A date picker, as in the source. `v` = the date as the sheet stores it (d-Mon-yy); Save writes it back that way too. */
function DateField({ id, name, label, v }: { id: string; name: string; label: string; v: string }) {
  return (
    <div>
      <label htmlFor={id}>{label}</label>
      <input id={id} name={name} type="date" defaultValue={toISO(v)} />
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
  const [af, setAf] = useState(toISO(x.actualFinish));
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
                if (s === "Completed" && !af) setAf(toISO(today));
              }}
            >
              {s}
            </button>
          ))}
        </div>
        <input type="hidden" name="status" value={st} />
        <label htmlFor="f8">Responsible person</label>
        <PplSel id="f8" v={x.owner} people={people} />
        <div className="two">
          <DateField id="f12" name="plannedStart" label="Planned start" v={x.plannedStart} />
          <DateField id="f13" name="plannedFinish" label="Planned finish" v={x.plannedFinish} />
        </div>
        <div className="two">
          <DateField id="f14" name="actualStart" label="Actual start" v={x.actualStart} />
          <div>
            <label htmlFor="f15">Actual finish</label>
            <input id="f15" name="actualFinish" type="date" value={af} onChange={(e) => setAf(e.target.value)} />
          </div>
        </div>
        <label htmlFor="f21">Delay / blocker reason</label>
        <textarea id="f21" name="blocker" defaultValue={x.blocker} />
        <label htmlFor="f22">Next action</label>
        <textarea id="f22" name="nextAction" defaultValue={x.nextAction} />
        <label htmlFor="f23">Target date for next action</label>
        <input id="f23" name="nextActionDate" type="date" defaultValue={toISO(x.nextActionDate)} />
        <label htmlFor="f25">Remarks</label>
        <textarea id="f25" name="remarks" defaultValue={x.remarks} />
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
        <textarea id="g5" name="actual" defaultValue={x.actual} />
        <div className="two">
          <div>
            <label htmlFor="g8">Available qty</label>
            <input type="number" min={0} step="any" id="g8" name="availableQty" defaultValue={x.availableQty} />
          </div>
          <DateField id="g11" name="requiredBy" label="Required by" v={x.requiredBy} />
        </div>
        <label htmlFor="g14">Phase</label>
        <Sel id="g14" name="phase" opts={PHASES} v={x.phase || "Not decided"} />
        <label htmlFor="g10">Procurement status</label>
        <Sel id="g10" name="status" opts={PS} v={x.status} />
        <label htmlFor="g12">Responsible person</label>
        <PplSel id="g12" v={x.owner} people={people} />
        <label htmlFor="g13">Remarks / vendor</label>
        <textarea id="g13" name="remarks" defaultValue={x.remarks} />
      </div>
    </>
  );
}

/** A note, or (x = null) the new-note sheet of "+ Add note". */
function NoteForm({ x, newId, people, today }: { x: Note | null; newId: string; people: readonly string[]; today: string }) {
  const id = x ? x.id : newId;
  return (
    <>
      <Head title={x ? `${x.id} · ${x.topic}` : `New note ${id}`} sub={x ? x.date : "Log a discussion point on this extruder"} />
      <div className="db">
        <div className="two">
          <DateField id="n1" name="date" label="Date" v={x ? x.date : today} />
          <div>
            <label htmlFor="n5">Status</label>
            <Sel id="n5" name="status" opts={NS} v={x?.status || "Discussed"} />
          </div>
        </div>
        <label htmlFor="n2">Topic</label>
        <input id="n2" name="topic" defaultValue={x?.topic ?? ""} required />
        <label htmlFor="n3">Linked activity / item ID (e.g. G3-03, I07)</label>
        <input id="n3" name="linked" defaultValue={x?.linked ?? ""} />
        <label htmlFor="n4">What was discussed / decided</label>
        <textarea id="n4" name="discussed" required defaultValue={x?.discussed ?? ""} />
        <label htmlFor="n6">Owner</label>
        <PplSel id="n6" v={x?.owner ?? ""} people={people} />
        <label htmlFor="n7">Next step</label>
        <textarea id="n7" name="nextStep" defaultValue={x?.nextStep ?? ""} />
        <label htmlFor="n8">Source</label>
        <input id="n8" name="source" defaultValue={x?.source ?? ""} />
      </div>
    </>
  );
}

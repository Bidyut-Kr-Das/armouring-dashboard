"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import {
  GMAIL,
  OFF_TITLE,
  PST,
  PT,
  SC,
  aboutOf,
  appHref,
  decOf,
  docOf,
  isAppr,
  isOpen,
  isThread,
  mainLabel,
  needsMd,
  pItem,
  pendingLists,
  ptOf,
  subjOf,
  ticked,
  type Check,
  type PType,
  type Pending as P,
  type Vendor,
} from "@/lib/khg/apps/capital-goods";
import { cssVar } from "./parts";

/** A button of the source that writes / approves / sends: shown as in the app, switched off in this pass. */
const Off = ({ g, children }: { g?: boolean; children: ReactNode }) => (
  <button className={g ? "btn g" : "btn"} type="button" disabled title={OFF_TITLE}>
    {children}
  </button>
);

const BOX = { whiteSpace: "pre-wrap", fontSize: 14, background: "var(--bg,#f5f7fa)", borderRadius: 8, padding: 10, margin: "6px 0" } as const;
const ROW = { gap: 6, flexWrap: "wrap" } as const;

/** 📝 MD Checklist: what the MD has given, and what he still has to come back on. The ticks are his: switched off here. */
function Checklist({ rows }: { rows: Check[] }) {
  if (!rows.length) return null;
  const part = (p: string, ic: string, hint: string) => {
    const xs = rows.filter((x) => x.part === p);
    return (
      <>
        <p className="dh" style={{ margin: "10px 0 4px" }}>
          {ic} {p}{" "}
          <span className="m">
            ({xs.filter(ticked).length}/{xs.length} ticked) – {hint}
          </span>
        </p>
        {xs.map((r, i) => (
          <label key={i} style={{ display: "flex", gap: 10, alignItems: "flex-start", padding: "8px 0", borderTop: "1px solid var(--line,#e3e7ee)" }}>
            <input type="checkbox" checked={ticked(r)} disabled readOnly title={OFF_TITLE} style={{ width: 22, height: 22, flex: "none", marginTop: 1 }} />
            <span>
              <b>{r.id}</b> · <span style={ticked(r) ? { textDecoration: "line-through", opacity: 0.6 } : undefined}>{r.item}</span>
              <br />
              <span className="m">
                {r.subject} · {r.date}
                {r.note ? " · " + r.note : ""}
                {ticked(r) && r.on ? " · ticked " + r.on : ""}
              </span>
            </span>
          </label>
        ))}
      </>
    );
  };
  return (
    <details className="pdef" style={{ marginBottom: 12 }}>
      <summary>
        <b>📝 MD Checklist: Given and To Reply</b>
      </summary>
      <p className="m" style={{ margin: "6px 0 0" }}>
        For your memory: what you have given us, and what you still have to come back to us on. Tick saves to the sheet (tab App – MD Checklist).
      </p>
      {part("Given by MD", "📤", "given / decided by you")}
      {part("MD to come back", "↩️", "you still have to tell us")}
    </details>
  );
}

const Draft = ({ text }: { text: string }) => (
  <details className="vd">
    <summary>📄 View draft</summary>
    <pre>{text}</pre>
  </details>
);

const Recorded = ({ r }: { r: P }) =>
  r.decision ? (
    <p className="m" style={{ color: "var(--ink)" }}>
      <b>Recorded:</b> {r.decision}
      {r.suggestion ? " · Suggestion: " + r.suggestion : ""}
    </p>
  ) : null;

/** The full card of one pending item: what it is, its drafts, the MD's decision buttons, status and note. */
function Card({ r, vendors }: { r: P; vendors: Vendor[] }) {
  const [nm, ic, co] = pItem(r);
  const dd = decOf(r);
  const pt = PT.find((p) => p[0] === ptOf(r))!;
  const asked = /asked us/i.test(r.type),
    sent = /^reminder sent/i.test(r.status),
    dropped = /^dropped/i.test(r.status);
  const noReply = vendors.filter((v) => v.rfq === r.rfq && v.st === "Replied – no offer");
  const [noq, setNoq] = useState(false);
  const noteId = useId();
  const d = docOf(r),
    href = appHref(d);
  return (
    <div className={dd ? "pi closed" : "pi"} style={cssVar("--ic", dd ? "#9e9e9e" : co)}>
      {dd && <p className="dbadge">{dd}</p>}
      <div className="ph">
        <span className="pic">{ic}</span>
        <span className="pn">{nm}</span>
        <span className="pc">
          {r.id}
          {/^(done|dropped)/i.test(r.status) ? " · " + r.status : ""}
        </span>
      </div>
      <p className="t" style={{ fontWeight: 500 }}>
        {r.item}
      </p>
      <p className="m">
        <span className="chip">
          {pt[2]} {pt[1]}
        </span>{" "}
        <span className="chip">{subjOf(r)}</span> {r.vendor} · updated {r.upd}
      </p>
      {dropped && (
        <p className="pdef" style={{ margin: "6px 0" }}>
          🗑️ <b>Dropped</b>
          {r.decision ? " – " + r.decision : ""} <Off g>↩️ Undo drop</Off>
        </p>
      )}
      {/needs md input/i.test(r.note) && !dropped && (
        <p className="chip due" style={{ display: "inline-block", margin: "6px 0" }}>
          ⚠️ Needs your input – fill the [MD INPUT] parts with “Give my suggestion”
        </p>
      )}
      {isAppr(r) ? (
        <div className="draft">
          <p className="dh">📄 Draft for your approval (not sent)</p>
          {d && (
            <p>
              <a className="btn" style={{ display: "inline-block", textDecoration: "none" }} href={href} {...(href === d ? { target: "_blank", rel: "noopener" } : {})}>
                📄 Open the full RFQ
              </a>
            </p>
          )}
          {r.mail && <div style={BOX}>{r.mail}</div>}
          {r.wa && (
            <>
              <p className="dh">💬 WhatsApp – draft (not sent)</p>
              <div style={BOX}>{r.wa}</div>
            </>
          )}
          <p className="dh">Your decision on this draft:</p>
          <Recorded r={r} />
          <div className="row" style={ROW}>
            <Off>✅ Approve</Off>
            <Off g>✏️ Redraft</Off>
            <Off g>💡 Give my suggestion</Off>
            <Off g>⏸️ Hold</Off>
          </div>
          <p className="m">Approve only records your yes. Nothing goes to any vendor until you say &quot;send&quot; in words.</p>
        </div>
      ) : r.mail || r.wa ? (
        <div className="draft">
          {sent && (
            <p className="m" style={{ color: "var(--ink)" }}>
              <b>Already sent:</b> {r.note}
            </p>
          )}
          <p className="dh">
            ✉️ {asked ? "Reply mail" : "Reminder mail"}
            {sent ? " (as sent)" : " – draft (not sent)"}
          </p>
          <Draft text={r.mail} />
          {r.wa && (
            <>
              <p className="dh">💬 WhatsApp – draft (not sent)</p>
              <Draft text={r.wa} />
            </>
          )}
          <p className="dh">Send this reminder by:</p>
          <div className="seg sc">
            {SC.map((c) => (
              <button key={c} type="button" aria-pressed={(r.choice || "Not decided") === c} disabled title={OFF_TITLE}>
                {c}
              </button>
            ))}
          </div>
          <p className="m">Vendor list: sheet tab &quot;App – Reminder List&quot;.</p>
          <p className="dh">Your decision on this draft:</p>
          <Recorded r={r} />
          <div className="row" style={ROW}>
            <Off>📤 {asked ? "Send reply" : "Send reminder"}</Off>
            {!asked && <Off>🔁 Re-mail</Off>}
            <Off g>✏️ Redraft</Off>
            <Off g>💡 Give my suggestion</Off>
            <Off g>{asked ? "🗑️ Drop this query" : "🚫 No further reminder"}</Off>
            {!asked && (
              <button className="btn g" type="button" aria-expanded={noq} onClick={() => setNoq(!noq)}>
                📭 Replied, no quotation ({noReply.length})
              </button>
            )}
          </div>
          <div style={{ marginTop: 8 }}>
            {noq && (
              <div className="pdef">
                <b>
                  Replied but no quotation yet – {r.rfq || r.subject} ({noReply.length})
                </b>
                {noReply.length ? (
                  <ul style={{ paddingLeft: 18, margin: "8px 0" }}>
                    {noReply.map((v) => (
                      <li key={v.key} style={{ marginBottom: 8 }}>
                        <b>{v.name}</b>
                        {v.rep && (
                          <>
                            <br />
                            <span className="m">👤 {v.rep}</span>
                          </>
                        )}
                        {v.reply && (
                          <>
                            <br />
                            <span className="m">Their reply: {v.reply.slice(0, 160)}</span>
                          </>
                        )}
                        <br />
                        {isThread(v.key) && (
                          <a target="_blank" rel="noopener" href={GMAIL + v.key}>
                            Open enquiry mail
                          </a>
                        )}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="m">None for this item.</p>
                )}
                {noReply.length > 0 && (
                  <>
                    <Off>✏️ Ask Claude to draft a quotation chaser</Off>
                    <p className="m">Draft only – nothing is sent without your approval.</p>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      ) : null}
      <div className="seg">
        {PST.map((s) => (
          <button key={s} type="button" aria-pressed={(r.status || "Open") === s} disabled title={OFF_TITLE}>
            {s}
          </button>
        ))}
      </div>
      <label className="sub" htmlFor={noteId}>
        Decision / note
      </label>
      <textarea id={noteId} defaultValue={r.note} readOnly title={OFF_TITLE} />
      <p className="m" style={{ marginTop: 6 }}>
        Every tap saves at once – no Save button needed. Note saves when you leave the box.
      </p>
      <span className="state" />
    </div>
  );
}

type Props = {
  pending: P[];
  checklist: Check[];
  vendors: Vendor[];
  ptype: PType | "";
  setPtype: (t: PType | "") => void;
  /** Open full cards, by index in `pending`. */
  open: ReadonlySet<number>;
  toggle: (i: number) => void;
  /** A card to bring into view (the Crane RFQ tile of Home), by index; -1 none. */
  focus: number;
};

/** Pending: what needs the MD today, then waiting for vendors, our own work, already decided / done, and the MD checklist. */
export function Pending({ pending, checklist, vendors, ptype, setPtype, open, toggle, focus }: Props) {
  useEffect(() => {
    if (focus < 0) return;
    const f = document.getElementById(`kc-pf-${focus}`);
    if (!f) return;
    const d = f.closest("details");
    if (d) d.open = true;
    (f.previousElementSibling ?? f).scrollIntoView({ block: "start" });
  }, [focus]);

  const idx = new Map(pending.map((r, i) => [r, i]));
  const rows = pending.filter((r) => !ptype || ptOf(r) === ptype);
  if (!rows.length)
    return (
      <div id="plist">
        <Checklist rows={checklist} />
        <div className="pdef">
          <b>What is Pending?</b> Open actions on capital goods purchase that we still owe a vendor (a reply, an answer, a resend) or that we have to finish ourselves (calls, comparison). An item leaves this list when its status is Done or Dropped. Pick a type below, then items are grouped by subject.
        </div>
        <div className="tiles">
          {PT.map(([k, l, ic]) => (
            <button key={k} type="button" className={ptype === k ? "tile on" : "tile"} onClick={() => setPtype(k)}>
              <span className="tn">
                {ic} {pending.filter((x) => ptOf(x) === k && isOpen(x)).length}
              </span>
              <span className="tl">{l}</span>
              <span className="tm">open items</span>
            </button>
          ))}
          <button type="button" className={!ptype ? "tile on" : "tile"} onClick={() => setPtype("")}>
            <span className="tn">{pending.filter(isOpen).length}</span>
            <span className="tl">All pending</span>
          </button>
        </div>
        <p className="empty">No pending items in the sheet.</p>
      </div>
    );

  const { N, W, D, O } = pendingLists(pending);
  const cc = (r: P) => {
    const i = idx.get(r)!;
    const [nm, ic, co] = pItem(r);
    const need = needsMd(r),
      isOpenCard = open.has(i);
    return (
      <div key={i} style={{ display: "contents" }}>
        <div className={need ? "cc" : "cc dim"} style={cssVar("--ic", need ? co : "#9e9e9e")}>
          <span className="pic">{ic}</span>
          <div className="cb">
            <div className="ct">{nm}</div>
            <div className="ca">{decOf(r) || aboutOf(r) || r.item}</div>
            <div className="cd">{r.id}</div>
          </div>
          <button className={need ? "btn" : "btn g"} type="button" aria-expanded={isOpenCard} onClick={() => toggle(i)}>
            {mainLabel(r)}
          </button>
        </div>
        <div className="pfull" id={`kc-pf-${i}`} hidden={!isOpenCard}>
          <Card r={r} vendors={vendors} />
        </div>
      </div>
    );
  };
  const sec = (t: string, L: P[], hint: string) =>
    L.length ? (
      <details className="psec">
        <summary>
          {t} ({L.length})
        </summary>
        <p className="m">{hint}</p>
        {L.map(cc)}
      </details>
    ) : null;
  return (
    <div id="plist">
      <p className="need">{N.length ? `👉 ${N.length} thing${N.length > 1 ? "s" : ""} need${N.length > 1 ? "" : "s"} you today` : "✅ Nothing needs you today"}</p>
      {N.length ? N.map(cc) : <p className="empty">All caught up.</p>}
      <h3 style={{ margin: "22px 0 6px" }}>Everything else</h3>
      {sec("⏳ Waiting for vendors", W, "We sent a mail or reply; waiting for the vendor.")}
      {sec("🛠️ Our own work", O, "Work we are doing ourselves. Nothing needed from you now.")}
      {sec("✅ Already decided / Done", D, "You have decided these, or they are finished.")}
      <Checklist rows={checklist} />
    </div>
  );
}

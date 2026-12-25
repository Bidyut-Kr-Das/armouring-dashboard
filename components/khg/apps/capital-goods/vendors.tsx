"use client";
import { ArrowLeft } from "lucide-react";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { GMAIL, RFQ, ST, cls, filterVendors, isThread, lakh, pline, qst, toIso, type Vendor } from "@/lib/khg/apps/capital-goods";
import { offTitle, useKhgPerms } from "../perms";
import { saveVendor } from "./actions-vendor";
import { RegionBadge, Rep, StatusBadge } from "./parts";

export type VendorFilter = { q: string; fr: string; fs: string };

/** The Vendors screen: every RFQ mail, by RFQ and status, offers first. */
export function Vendors({ vendors, f, setF, onOpen }: { vendors: Vendor[]; f: VendorFilter; setF: (f: VendorFilter) => void; onOpen: (v: Vendor) => void }) {
  const L = filterVendors(vendors, f.q, f.fr, f.fs);
  return (
    <>
      <div className="filters">
        <input type="search" placeholder="Search vendor" aria-label="Search vendor" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} />
        <select aria-label="RFQ" value={f.fr} onChange={(e) => setF({ ...f, fr: e.target.value })}>
          <option value="">All RFQs</option>
          {Object.values(RFQ).map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
        <select aria-label="Status" value={f.fs} onChange={(e) => setF({ ...f, fs: e.target.value })}>
          <option value="">All statuses</option>
          <option value="_replied">Any reply</option>
          <option value="_offers">All offers</option>
          {ST.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </div>
      <p className="state">
        {L.length} of {vendors.length} RFQ mails
      </p>
      <div className="list">
        {L.length ? (
          L.map((v) => {
            const [ql, qc] = qst(v);
            return (
              <div key={`${v.key}|${v.rfq}`} style={{ display: "contents" }}>
                <button className="v" type="button" onClick={() => onOpen(v)}>
                  <span className="n">{v.name}</span>
                  <span className="m" style={{ color: "var(--ink)" }}>
                    {v.rep || "Contact not found yet"}
                  </span>
                  <span className="m">
                    {v.rfq}
                    {v.price ? " · Rs " + v.price : ""}
                    {v.next ? " · Next: " + v.next : ""}
                  </span>
                  {v.parts.length > 0 && (
                    <span className="m" style={{ color: "var(--ink)" }}>
                      {pline(v)}
                    </span>
                  )}
                  <span className="row" style={{ gap: 6 }}>
                    {v.z && <RegionBadge z={v.z} />}
                    <StatusBadge c={cls(v.st)}>{v.st}</StatusBadge>
                    <StatusBadge c={qc}>{ql}</StatusBadge>
                  </span>
                  <span className="m">
                    {v.remind ? "Last reminder: " + v.remind : "No reminder sent yet"}
                    {v.files.length ? ` · ${v.files.length} quotation file${v.files.length > 1 ? "s" : ""}` : ""}
                  </span>
                </button>
                <div className="row" style={{ margin: "-4px 0 8px 14px", gap: 14 }}>
                  {v.rep && /\d{5}/.test(v.rep) && (
                    <span className="m">
                      Call: <Rep t={v.rep.replace(/^[^–]*– ?/, "")} />
                    </span>
                  )}
                  {v.files.map((file, i) => (
                    <a key={i} className="qlink" target="_blank" rel="noopener" href={file.u}>
                      Open quotation{v.files.length > 1 ? ": " + file.n.slice(0, 28) : ""}
                    </a>
                  ))}
                  {isThread(v.key) && (
                    <a className="m" target="_blank" rel="noopener" href={GMAIL + v.key}>
                      Open enquiry mail
                    </a>
                  )}
                </div>
              </div>
            );
          })
        ) : (
          <p className="empty">No vendor matches these filters.</p>
        )}
      </div>
    </>
  );
}

/**
 * The vendor sheet (bottom dialog): contact, item-wise prices, quotation files, the reply, and our status / offer /
 * terms. "Save to sheet" writes App – RFQ Vendors (the row of the Gmail thread id) for a reader who may write; for
 * anyone else the fields are read only and the button is off.
 */
export function VendorDialog({ v, onClose, onHome }: { v: Vendor | null; onClose: () => void; onHome: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (v && !d.open) d.showModal();
    if (!v && d.open) d.close();
  }, [v]);
  const hasT = !!v && isThread(v.key);
  const perms = useKhgPerms();
  const off = offTitle(perms);
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ t: string; err?: boolean; for: string }>({ t: "", for: "" });
  const id = v ? `${v.key}|${v.rfq}` : "";
  async function save() {
    if (!v || !form.current || off || busy) return;
    const f = new FormData(form.current);
    const g = (n: string) => String(f.get(n) ?? "");
    setBusy(true);
    setMsg({ t: "Saving…", for: id });
    let r: Awaited<ReturnType<typeof saveVendor>>;
    try {
      r = await saveVendor({
        actionId: crypto.randomUUID(),
        shown: { key: v.key, rfq: v.rfq, st: v.st, price: v.price, next: v.next, rem: v.rem, remind: v.remind, del: v.del, pay: v.pay },
        input: { st: g("st"), price: g("price"), next: g("next"), rem: g("rem"), remind: g("remind"), del: g("del"), pay: g("pay") },
      });
    } catch {
      r = { ok: false, reason: "failed", message: "sheet error" };
    }
    setBusy(false);
    if (!r.ok) return setMsg({ t: r.reason === "stale" || r.message.startsWith("Changed by someone else") ? r.message : `Not saved: ${r.message.replace(/\.$/, "")}.${r.reason === "failed" ? " Try again." : ""}`, err: true, for: id });
    setMsg({ t: "", for: "" });
    router.refresh();
    onClose();
  }
  return (
    <dialog ref={ref} onClose={onClose}>
      {v && (
        <form ref={form} method="dialog" key={id} onSubmit={(e) => e.preventDefault()}>
          <h2>{v.name}</h2>
          <p className="sub">
            {v.rfq} · sent {v.sent} · {v.to}
          </p>
          {hasT && (
            <>
              <p className="row" style={{ margin: "10px 0 0" }}>
                <a className="btn" href={GMAIL + v.key} target="_blank" rel="noopener" style={{ display: "inline-flex", alignItems: "center", textDecoration: "none" }}>
                  Open enquiry mail in Gmail
                </a>
              </p>
              <p className="sub" style={{ fontSize: 13, marginTop: 4 }}>
                Opens the thread in the purchase3@laserpowerinfra.com mailbox; that account must be signed in on this phone or browser.
              </p>
            </>
          )}
          <div>
            <p className="sub" style={{ margin: "10px 0 4px", color: "var(--ink)" }}>
              <b>Contact:</b> <Rep t={v.rep} />
            </p>
            {v.parts.length > 0 && (
              <>
                <p className="sub" style={{ margin: "10px 0 4px", fontWeight: 600, color: "var(--ink)" }}>
                  Item-wise prices (each, ex-GST)
                </p>
                {v.parts.map((x, i) => (
                  <div key={i} className="sub" style={{ margin: "2px 0", color: "var(--ink)" }}>
                    {x.n}: <b>{lakh(x.r)}</b> × {x.q}
                  </div>
                ))}
              </>
            )}
            {v.files.length > 0 && (
              <>
                <p className="sub" style={{ margin: "10px 0 4px", fontWeight: 600, color: "var(--ink)" }}>
                  Quotation files
                </p>
                {v.files.map((file, i) => (
                  <div key={i} style={{ margin: "4px 0" }}>
                    <a className="qlink" target="_blank" rel="noopener" href={file.u}>
                      Open quotation: {file.n.slice(0, 40)}
                    </a>
                    {file.d && (
                      <span className="sub" style={{ fontSize: 13 }}>
                        {" "}
                        received {file.d}
                      </span>
                    )}
                  </div>
                ))}
              </>
            )}
          </div>
          <div className="reply">{v.reply || "No reply yet (Mail Log is checked daily at 10:00)."}</div>
          <label htmlFor="d-st">Our status</label>
          <select id="d-st" name="st" defaultValue={v.st} disabled={!!off || busy} title={off}>
            {(ST.includes(v.st) ? ST : [v.st, ...ST]).map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <label htmlFor="d-price">Offer price (Rs, ex-GST)</label>
          <input id="d-price" name="price" inputMode="decimal" autoComplete="off" defaultValue={v.price} readOnly={!!off} title={off} />
          <label htmlFor="d-del">Delivery period</label>
          <input id="d-del" name="del" autoComplete="off" defaultValue={v.del} readOnly={!!off} title={off} />
          <label htmlFor="d-pay">Payment terms</label>
          <input id="d-pay" name="pay" autoComplete="off" defaultValue={v.pay} readOnly={!!off} title={off} />
          <label htmlFor="d-remind">Last reminder sent (date)</label>
          <input id="d-remind" name="remind" type="date" defaultValue={toIso(v.remind)} readOnly={!!off} title={off} />
          <p className="sub" style={{ fontSize: 13, margin: "4px 0 0" }}>
            Only records the date. Nothing is sent to the vendor from here.
          </p>
          <label htmlFor="d-next">Next action</label>
          <input id="d-next" name="next" autoComplete="off" defaultValue={v.next} readOnly={!!off} title={off} />
          <label htmlFor="d-rem">Remarks</label>
          <textarea id="d-rem" name="rem" defaultValue={v.rem} readOnly={!!off} title={off} />
          <p className={msg.for === id && msg.err ? "state err" : "state"}>{msg.for === id ? msg.t : ""}</p>
          <div className="row">
            <button className="btn" type="button" disabled={!!off || busy} title={off} onClick={save}>
              Save to sheet
            </button>
            <button className="btn g" type="button" onClick={onClose}>
              Close
            </button>
            <button className="btn g" type="button" onClick={onHome}>
              <ArrowLeft aria-hidden size={14} style={{ verticalAlign: "-2px", marginRight: 4 }} />
              Home
            </button>
          </div>
        </form>
      )}
    </dialog>
  );
}

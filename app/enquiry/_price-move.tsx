"use client";

import { Calculator } from "lucide-react";
import { useEffect, useState } from "react";
import { Button, Spinner } from "@/components/table/ui";
import { SettingsSheet } from "@/components/ui/sheet";
import type { DocketDraft, DocketMove } from "@/lib/tender/price-move-enquiries";

// The MD's price-move rule on one docket (user, 17-Dec-26; lib/tender/price-move-enquiries.ts): base and current aluminium price, the move,
// the discount offered and what is left for negotiation per item, with the drafted mails and their approval.

type Info = DocketMove & { mayDecide?: boolean; last?: { at: string; text: string; failed: boolean } | null; note?: string; error?: string };
const rs = (n: number | null) => (n == null ? "–" : `Rs ${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`);
const dmy = (d: string) => d.split("-").reverse().join("-");
const move = (n: number | null) => (n == null ? "–" : `${n > 0 ? "+" : ""}${n.toFixed(2)}%`);
const quiet = "text-sm text-ink-2";
const box = "rounded-md border border-line p-3";
const ask = async (url: string, body?: object): Promise<Info> => {
  const res = await fetch(url, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : undefined).catch(() => null);
  const j = await res?.json().catch(() => null);
  return res?.ok && j ? j : ({ error: j?.error ?? "Could not reach the server. Try again." } as Info);
};
const Facts = ({ rows }: { rows: [string, string][] }) => (
  <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1 text-sm">
    {rows.map(([k, v]) => <div key={k} className="contents"><dt className="text-ink-2">{k}</dt><dd className="wrap-break-word">{v}</dd></div>)}
  </dl>
);

function Draft({ d, may, busy, act }: { d: DocketDraft; may: boolean; busy: boolean; act: (body: object) => void }) {
  const [sure, setSure] = useState(false);
  return (
    <div className={`${box} space-y-2`}>
      <p className="text-sm font-medium">{d.kind === "RISE" ? "Withdrawal and new quotation" : "Discount"} drafted {d.at}, aluminium {move(d.movePct)} at {rs(d.alNow)}</p>
      {d.mails.map((m) => (
        <details key={m.ref}>
          <summary className="cursor-pointer text-sm font-medium text-accent-ink">{m.subject}</summary>
          <pre className="mt-1 rounded-md border border-line p-2 font-sans text-sm whitespace-pre-wrap">{m.body}</pre>
        </details>
      ))}
      {d.blocked && <p className="text-sm text-bad">Cannot be sent yet: {d.blocked} is not known.</p>}
      {may ? (
        <div className="flex flex-wrap items-center gap-2">
          {sure ? <Button size="sm" disabled={busy} onClick={() => act({ event: d.id, decision: "approve" })}>Yes, send to the party</Button>
            : <Button size="sm" disabled={busy || !!d.blocked} onClick={() => setSure(true)}>Approve and send</Button>}
          {sure ? <Button size="sm" disabled={busy} onClick={() => setSure(false)}>Cancel</Button> : <Button size="sm" disabled={busy} onClick={() => act({ event: d.id, decision: "reject" })}>Reject</Button>}
        </div>
      ) : <p className={quiet}>An admin approves or rejects this mail.</p>}
    </div>
  );
}

function Calculation({ docket, onChange }: { docket: string; onChange: (step: string) => void }) {
  const [info, setInfo] = useState<Info | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    void ask(`/api/enquiry/price-move?docket=${encodeURIComponent(docket)}`).then((r) => { if (live) setInfo(r); });
    return () => { live = false; };
  }, [docket]);
  const act = async (body: { decision?: string }) => {
    setBusy(true);
    setError("");
    const r = await ask("/api/enquiry/price-move", { docket, ...body });
    setBusy(false);
    if (r.error) { setError(r.error); return; }
    setInfo(r);
    if (body.decision) onChange(body.decision === "approve" ? "Sent now" : "Rejected now");
  };
  if (!info) return <p role="status" className={`${quiet} flex items-center gap-2`}><Spinner className="size-3.5" /> Reading the calculation</p>;
  if (info.error) return <p role="alert" className="text-sm text-bad">{info.error}</p>;
  const r = info.rules;
  return (
    <div className="space-y-4">
      <p className={quiet}>
        Aluminium now: <b>{info.al == null ? `not available (${info.alError})` : `${rs(info.al)} per kg, ${dmy(info.alDate)}`}</b>. A rise of {r.trigger * 100}% or more withdraws and quotes again; a fall of {r.trigger * 100}% or more
        offers {r.discountShare * 100}% of it and keeps {Math.round((1 - r.discountShare) * 100)}% for negotiation. Firm quotations only, within validity and {r.lifeMonths} month of the first quotation.
        {r.autoSend ? " Mails go without approval." : " No mail goes without approval."}
      </p>
      {info.note && <p role="status" className="text-sm text-good">{info.note}</p>}
      {error && <p role="alert" className="text-sm text-bad">{error}</p>}
      {info.quotations.map((q) => (
        <section key={q.no} className="space-y-3">
          <h3 className="text-base font-semibold">Quotation {q.no}</h3>
          <Facts rows={[["First quotation", dmy(q.date)], ["Life cycle ends", dmy(q.cycleEnd)], ["Account holder", `${q.holder || "not given"}${q.holderMail ? ` (${q.holderMail})` : ", mail address not known"}`], ["Party mail", q.partyMail || "not known"], ...(q.closed ? ([["Closed", q.closed]] as [string, string][]) : [])]} />
          <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); void act({ quotation: q.no, validTill: String(new FormData(e.currentTarget).get("till") ?? "") } as object); }}>
            <label className="grid gap-1 text-sm text-ink-2">Valid till
              <input key={q.validTill} name="till" type="date" required defaultValue={q.validTill} disabled={!info.mayDecide} className="h-8 rounded-md border border-line bg-transparent px-2 text-sm text-ink" />
            </label>
            {info.mayDecide && <Button size="sm" type="submit" disabled={busy}>Save validity</Button>}
          </form>
          {q.drafts.map((d) => <Draft key={d.id} d={d} may={!!info.mayDecide} busy={busy} act={(b) => void act(b)} />)}
          {q.items.map((i) => (
            <details key={i.id} className={box} open={q.items.length <= 3}>
              <summary className="cursor-pointer text-sm font-medium">{i.item}, {i.qty} km: {i.next || "aluminium price not available"}</summary>
              <div className="mt-2">
                <Facts rows={[
                  ["Quoted rate per km", `${rs(i.quoted)}${i.rev > 1 ? ` (revision ${i.rev})` : ""}`], ["Base aluminium price", `${rs(i.baseAl)} per kg`], ["Current aluminium price", i.nowAl == null ? "–" : `${rs(i.nowAl)} per kg`],
                  ["Price moved", move(i.movePct)], ["Effect on the rate per km", `${rs(i.change)} (${rs(i.perRupee)} per km for each Rs 1 per kg)`],
                  ["Discount already offered", rs(i.discount)], ["Left for negotiation", rs(i.left)], ["Net rate per km", rs(i.net)],
                ]} />
              </div>
            </details>
          ))}
          {q.log.length > 0 && <ul className={`${quiet} list-disc pl-4`}>{q.log.map((l, n) => <li key={n}>{l.at}: {l.kind === "RISE" ? "withdrawal and new quotation" : "discount"} at {move(l.movePct)}, {l.status.toLowerCase()}{l.by ? ` by ${l.by}` : ""}{l.error ? `. Not all sent: ${l.error}` : ""}</li>)}</ul>}
        </section>
      ))}
      {!info.quotations.length && !info.skips.length && <p className={quiet}>This quotation is not in the rule yet. The enquiries are read once an hour.</p>}
      {info.skips.length > 0 && (
        <section className="space-y-1">
          <h3 className="text-sm font-semibold">Not calculated</h3>
          <ul className={`${quiet} list-disc pl-4`}>{info.skips.map((s, n) => <li key={n}>{s.item}: {s.why}</li>)}</ul>
        </section>
      )}
      {info.mayDecide && (
        <div className="space-y-2 border-t border-line pt-3">
          <p className={info.last?.failed ? "text-sm text-bad" : quiet}>{info.last ? `Last run on all enquiries ${info.last.at}: ${info.last.text}` : "The rule has not run on the enquiries yet."}</p>
          <Button size="sm" disabled={busy} onClick={() => void act({ run: true } as object)}>{busy ? "Working..." : "Run on all enquiries now"}</Button>
        </div>
      )}
    </div>
  );
}

export const PriceMoveSheet = ({ docket, onChange }: { docket: string; onChange: (step: string) => void }) => (
  <SettingsSheet size="sm" icon={<Calculator className="size-3.5" aria-hidden />} label="Calculation" title={`Price move – ${docket}`}><Calculation docket={docket} onChange={onChange} /></SettingsSheet>
);

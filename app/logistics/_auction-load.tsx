"use client";

import { ArrowRight, Check, Copy } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Button, FIELD, Input } from "@/components/table/ui";
import { Field } from "@/components/ui/field";
import { ErrorNote, Skeleton } from "@/components/ui/feedback";
import { DETAILS, detailsOf, rupees, type DetailKey } from "@/lib/freight/rules";
import type { LoadView } from "@/lib/freight/views";
import {
  addAuctionTime, addTruckAction, allotLoad, cancelAuctionAction, cancelLoadAction, closeAuctionNow, editLoadAction, rejectOfferAction, removeBid, removeTruckAction, saveFoAction, setRateAction, sheetNoticeSeen, undoAllotment, type Result,
} from "./auction-actions";
import { Alert, useAct, useView } from "./_auction-tables";

const when = (d: string) => new Date(d).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });

const clock = (d: string | Date) => new Date(d).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" });

/** Time left by the server's clock, so a wrong clock on the reader's computer does not matter. */
export function Countdown({ to, now }: { to: string; now: string }) {
  const [left, setLeft] = useState(() => Date.parse(to) - Date.parse(now));
  useEffect(() => {
    const skew = Date.parse(now) - Date.now();
    const tick = () => setLeft(Date.parse(to) - Date.now() - skew);
    const first = setTimeout(tick, 0), t = setInterval(tick, 1000);
    return () => { clearTimeout(first); clearInterval(t); };
  }, [to, now]);
  const s = Math.max(0, Math.ceil(left / 1000)), pad = (n: number) => String(n).padStart(2, "0");
  return <span className="num tabular-nums">{s >= 3600 ? `${Math.floor(s / 3600)}:${pad(Math.floor(s / 60) % 60)}` : Math.floor(s / 60)}:{pad(s % 60)}</span>;
}

const Fact = ({ label, children }: { label: string; children: ReactNode }) => (children ? <div className="min-w-0"><dt className="text-xs text-ink-2">{label}</dt><dd className="text-md text-ink [overflow-wrap:anywhere]">{children}</dd></div> : null);
const Title = ({ children, aside }: { children: ReactNode; aside?: ReactNode }) => <div className="mb-2 flex flex-wrap items-center justify-between gap-2 border-b border-line pb-1.5"><h3 className="text-label font-semibold text-ink">{children}</h3>{aside}</div>;

/** A button that asks for a reason (and minutes) in place before it acts. */
function Ask({ label, minutes, danger, run }: { label: string; minutes?: boolean; danger?: boolean; run: (reason: string, minutes: number) => Promise<Result> }) {
  const [open, setOpen] = useState(false), [reason, setReason] = useState(""), [mins, setMins] = useState("10");
  const { busy, error, run: go } = useAct();
  if (!open) return <Button size="sm" className={danger ? "text-bad" : undefined} onClick={() => setOpen(true)}>{label}</Button>;
  return (
    <form className="edge w-full space-y-2 rounded-lg p-3" onSubmit={(e) => { e.preventDefault(); void go(() => run(reason, Number(mins)), () => { setOpen(false); setReason(""); }); }}>
      {minutes && <Field label="Minutes to add"><Input inputMode="numeric" value={mins} onChange={(e) => setMins(e.target.value)} required /></Field>}
      <Field label={`${label}: reason`}><Input autoFocus value={reason} onChange={(e) => setReason(e.target.value)} required minLength={3} /></Field>
      <Alert>{error}</Alert>
      <div className="flex gap-2"><Button type="submit" size="sm" variant="primary" disabled={busy}>{label}</Button><Button size="sm" onClick={() => setOpen(false)}>Keep as it is</Button></div>
    </form>
  );
}

export function LoadWindow({ id, mayEdit, onStart }: { id: string; mayEdit: boolean; onStart: (id: number) => void }) {
  const { data: l, error, reload } = useView<LoadView>(`load?id=${id}`, 5000, true);
  const { busy, error: refused, run } = useAct(reload);
  const [other, setOther] = useState(false), [edit, setEdit] = useState(false);
  if (!l) return error ? <ErrorNote message={error} onRetry={reload} /> : <Skeleton rows={6} />;
  const then = async (r: Promise<Result>) => { const x = await r; if (x.ok) await reload(); return x; };
  const a = l.auction, open = a?.status === "OPEN", started = !!a && Date.parse(a.startsAt) <= Date.parse(l.now);
  const left = l.trucksNeeded - l.allotments.reduce((n, x) => n + x.trucks, 0);
  const waiting = a?.bids.filter((b) => !l.allotments.some((x) => x.transporterId === b.transporterId)) ?? [];
  return (
    <>
      {error && <Alert>{error}</Alert>}
      {l.sheetChanged && <div className="flex flex-wrap items-center gap-3 rounded-sm bg-warn-soft px-3 py-2 text-md text-warn"><span className="flex-1">This requisition was changed or got an FO in the sheet after the auction started. Check the sheet.</span>{mayEdit && <Button size="sm" disabled={busy} onClick={() => run(() => sheetNoticeSeen(l.id))}>Checked</Button>}</div>}
      {l.stageReason && <p className="rounded-sm bg-hover px-3 py-2 text-md text-ink-2">{l.stageReason}</p>}
      <section>
        <p className="mb-3 flex flex-wrap items-center gap-2 text-lg font-semibold text-ink">{l.loading}<ArrowRight className="size-4 text-ink-3" aria-label="to" />{l.unloading || "(see address)"}</p>
        {edit ? <EditLoad l={l} then={then} onDone={() => setEdit(false)} /> : (
          <>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
              {DETAILS.map(([k, label]) => (k.endsWith("Address") ? <div key={k} className="col-span-full"><dl><Fact label={label}>{l[k]}</Fact></dl></div> : <Fact key={k} label={label}>{l[k]}</Fact>))}
              <Fact label="Party">{l.party}</Fact><Fact label="ERP DI no">{l.diNos}</Fact><Fact label="Company">{l.company}</Fact>
            </dl>
            {mayEdit && !l.foInSheet && ["NEW", "LIVE", "ALLOTMENT"].includes(l.stage) && <Button size="sm" className="mt-3" onClick={() => setEdit(true)}>Edit details</Button>}
          </>
        )}
      </section>

      {l.foInSheet && <p className="rounded-sm bg-hover px-3 py-2 text-md text-ink-2">Not open for auction: the truck requirement sheet already has an FO for this load, or it is no longer pending there.</p>}
      {l.stage === "NEW" && !l.foInSheet && mayEdit && <Button variant="primary" onClick={() => onStart(l.id)}>Start auction</Button>}

      {a && (
        <section>
          <Title aside={<span className="text-md text-ink-2">{open ? started ? <>Ends in <b className="text-ink"><Countdown to={a.endsAt} now={l.now} /></b></> : <>Starts in <b className="text-ink"><Countdown to={a.startsAt} now={l.now} /></b></> : `Ended ${when(a.endsAt)}`}</span>}>Rates ({a.bids.length} of {a.invited.length} invited)</Title>
          {a.bids.length ? (
            <ol className="divide-y divide-line">
              {a.bids.map((b, i) => (
                <li key={b.transporterId} className={`flex flex-wrap items-center gap-x-3 gap-y-2 py-2 text-md ${i ? "text-ink-2" : "font-semibold text-ink"}`}>
                  <span className="num w-8">L{i + 1}</span>
                  <span className="min-w-0 flex-1"><span>{b.name}</span>{b.trusted && <span className="ml-2 rounded-full bg-good-soft px-2 py-0.5 text-xs font-medium text-good">Trusted</span>}
                    <span className="block text-xs font-normal text-ink-2">{[...b.earlier, { id: 0, rate: b.rate, at: b.at, enteredBy: b.enteredBy }].map((x) => `${rupees(x.rate)} at ${clock(x.at)}${x.enteredBy && ` by ${x.enteredBy}`}`).join(", ")}</span>
                    {b.remark && <span className="block text-xs font-normal text-ink [overflow-wrap:anywhere]">Remark: {b.remark}</span>}
                  </span>
                  <span>{b.trucks} truck</span><span className="num w-24 text-right">{rupees(b.rate)}</span>
                  {mayEdit && open && <Ask label="Remove bid" run={(reason) => then(removeBid({ auctionId: a.id, transporterId: b.transporterId, reason }))} />}
                </li>
              ))}
            </ol>
          ) : <p className="py-2 text-md text-ink-3">No rate yet.</p>}
          {a.out.length > 0 && <ul className="mt-1 space-y-1 border-t border-line pt-2 text-xs text-ink-2">{a.out.map((b) => <li key={b.id}>{b.name}, <s>{rupees(b.rate)}</s> at {clock(b.at)}. {b.reason}</li>)}</ul>}
          {mayEdit && (open || l.stage === "ALLOTMENT") && <RateForm l={l} auction={a} then={then} />}
          {open && mayEdit && (
            <div className="mt-3 flex flex-wrap gap-2">
              <Button size="sm" variant="primary" disabled={busy || !started} onClick={() => run(() => closeAuctionNow(a.id))}>Close now</Button>
              <Ask label="Add time" minutes run={(reason, minutes) => then(addAuctionTime({ auctionId: a.id, minutes, reason }))} />
              <Ask label="Cancel auction" danger run={(reason) => then(cancelAuctionAction({ auctionId: a.id, reason }))} />
            </div>
          )}
        </section>
      )}
      <Alert>{refused}</Alert>

      {open && a && l.whatsapp === "off" && mayEdit && <Invite l={l} invited={a.invited} />}

      {l.allotments.map((x) => (
        <section key={x.id}>
          <Title aside={<span className="num text-md font-semibold text-ink">{x.trucks} truck at {rupees(x.rate)}</span>}>{x.name}</Title>
          <p className="text-xs text-ink-2">Accepted by {x.confirmedBy}{x.reason && `. Reason: ${x.reason}`}</p>
          <Fo key={x.fo ?? ""} l={l} x={x} mayEdit={mayEdit} then={then} />
          <Trucks x={x} mayEdit={mayEdit && l.stage !== "CANCELLED"} then={then} />
          {mayEdit && !x.fo && l.stage === "ALLOTMENT" && <div className="mt-3"><Ask label="Undo acceptance" danger run={(reason) => then(undoAllotment({ allotmentId: x.id, reason }))} /></div>}
        </section>
      ))}

      {a && l.stage === "ALLOTMENT" && left > 0 && waiting.length > 0 && <Offer key={`o${waiting[0].transporterId}:${waiting[0].rate}:${left}`} l={l} auctionId={a.id} bids={waiting} left={left} mayEdit={mayEdit} other={other} setOther={setOther} then={then} />}
      {l.stage === "ALLOTMENT" && left > 0 && mayEdit && (waiting.length
        ? other && <Allot key={`${waiting[0].transporterId}:${waiting[0].rate}:${left}`} l={l} bids={waiting} left={left} then={then} />
        : <p className="rounded-sm bg-warn-soft px-3 py-2 text-md text-warn">{left} truck still to allot, but no other transporter has bid. Cancel the load, or arrange it outside the auction.</p>)}

      {mayEdit && !l.foInSheet && !["DONE", "CANCELLED"].includes(l.stage) && <div className="border-t border-line pt-4"><Ask label="Cancel load" danger run={(reason) => then(cancelLoadAction({ loadId: l.id, reason }))} /></div>}
    </>
  );
}

type Then = (r: Promise<Result>) => Promise<Result>;
type Allotment = LoadView["allotments"][number];
type Bid = NonNullable<LoadView["auction"]>["bids"][number];

/** WhatsApp is off: the message to copy, and one link per number that opens WhatsApp with it written. */
function Invite({ l, invited }: { l: LoadView; invited: { name: string; mobiles: string[] }[] }) {
  const [copied, setCopied] = useState(false);
  const text = `*Laser Group Freight Auction*\n${l.loading} to ${l.unloading}, ${l.truckType}, ${l.trucksNeeded} truck\nStarts ${when(l.auction!.startsAt)}, ends ${when(l.auction!.endsAt)}\n\nGive your rate here: ${l.bidLink}`;
  return (
    <section>
      <Title aside={<Button size="sm" icon={<Copy className="size-3" aria-hidden />} onClick={() => navigator.clipboard.writeText(text).then(() => setCopied(true), () => setCopied(false))}>{copied ? "Copied" : "Copy message"}</Button>}>Send the link to {invited.length} transporters</Title>
      <p className="mb-2 text-xs text-ink-2">Automatic WhatsApp is off. Click a name to open WhatsApp with the message written.</p>
      <div className="flex flex-wrap gap-1.5">
        {invited.flatMap((t) => t.mobiles.map((m) => <a key={m} href={`https://wa.me/91${m}?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer" title={m} className="press rounded-full border border-line bg-surface px-3 py-1 text-xs text-ink-2 hover:border-accent hover:text-accent-ink">{t.name}</a>))}
      </div>
    </section>
  );
}

/** What transporters read about the load, changed by hand; they see it at once, also while the auction runs. */
function EditLoad({ l, then, onDone }: { l: LoadView; then: Then; onDone: () => void }) {
  const [f, setF] = useState(() => Object.fromEntries(Object.entries(detailsOf(l)).map(([k, v]) => [k, String(v)])) as Record<DetailKey, string>);
  const { busy, error, run } = useAct();
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void run(() => then(editLoadAction({ ...f, trucksNeeded: Number(f.trucksNeeded), loadId: l.id })), onDone); }}>
      <div className="grid gap-3 sm:grid-cols-2">
        {DETAILS.map(([k, label]) => <div key={k} className={k.endsWith("Address") || k === "item" ? "sm:col-span-2" : ""}><Field label={label}><Input value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></Field></div>)}
      </div>
      <p className="text-xs text-ink-2">Changed here only; the truck requirement sheet stays as it is.</p>
      <Alert>{error}</Alert>
      <div className="flex gap-2"><Button type="submit" size="sm" variant="primary" disabled={busy}>Save details</Button><Button size="sm" onClick={onDone}>Keep as it is</Button></div>
    </form>
  );
}

/** A price written by Laser for an invited transporter: told on the phone, or changed in talks. */
function RateForm({ l, auction, then }: { l: LoadView; auction: NonNullable<LoadView["auction"]>; then: Then }) {
  const free = auction.invited.filter((t) => !l.allotments.some((x) => x.transporterId === t.id));
  const [open, setOpen] = useState(false), [tp, setTp] = useState(0), [rate, setRate] = useState(""), [trucks, setTrucks] = useState(""), [reason, setReason] = useState("");
  const { busy, error, run } = useAct();
  const pick = (id: number) => { const b = auction.bids.find((x) => x.transporterId === id); setTp(id); setRate(b ? String(b.rate) : ""); setTrucks(String(b?.trucks ?? l.trucksNeeded)); };
  if (!free.length) return null;
  if (!open) return <div className="mt-3"><Button size="sm" onClick={() => { pick(auction.bids.find((b) => free.some((t) => t.id === b.transporterId))?.transporterId ?? free[0].id); setReason(""); setOpen(true); }}>Change or add a price</Button></div>;
  return (
    <form className="edge mt-3 space-y-3 rounded-lg p-3" onSubmit={(e) => { e.preventDefault(); void run(() => then(setRateAction({ auctionId: auction.id, transporterId: tp, rate: Number(rate), trucks: Number(trucks), reason })), () => setOpen(false)); }}>
      <Field label="Transporter"><select className={`${FIELD} h-8 w-full px-2`} value={tp} onChange={(e) => pick(Number(e.target.value))}>{free.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Price per truck"><Input inputMode="numeric" value={rate} onChange={(e) => setRate(e.target.value)} required /></Field>
        <Field label="Quantity (trucks)"><Input inputMode="numeric" value={trucks} onChange={(e) => setTrucks(e.target.value)} required /></Field>
      </div>
      <Field label="Reason for the change"><Input value={reason} onChange={(e) => setReason(e.target.value)} required minLength={3} /></Field>
      <Alert>{error}</Alert>
      <div className="flex gap-2"><Button type="submit" size="sm" variant="primary" disabled={busy}>Save price</Button><Button size="sm" onClick={() => setOpen(false)}>Keep as it is</Button></div>
    </form>
  );
}

/** The website's check of the lowest offer, and the final answer, which is always a person's. */
function Offer({ l, auctionId, bids, left, mayEdit, other, setOther, then }: { l: LoadView; auctionId: number; bids: Bid[]; left: number; mayEdit: boolean; other: boolean; setOther: (on: boolean) => void; then: Then }) {
  const { busy, error, run } = useAct();
  const [b, next] = bids, trucks = Math.min(left, b.trucks);
  const facts = [
    `Lowest of ${bids.length} ${bids.length > 1 ? "offers" : "offer"}${bids.length > 1 ? "" : ": no other rate to compare with"}`,
    b.trucks >= left ? `Can give all ${left} truck` : `Can give only ${b.trucks} of ${left} truck: accept it, then the next offer for the rest`,
    ...(next ? [`Next is ${next.name} at ${rupees(next.rate)}, ${rupees(next.rate - b.rate)} more`] : []),
  ];
  return (
    <section className="edge space-y-3 rounded-lg p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2"><h3 className="text-lg font-semibold text-ink">L1 offer: {b.name}</h3><span className="num text-lg font-semibold text-ink">{rupees(b.rate)} per truck</span></div>
      <ul className="space-y-1 text-md text-ink-2">{facts.map((f) => <li key={f} className="flex items-start gap-2"><Check className="mt-0.5 size-4 shrink-0 text-good" aria-hidden />{f}</li>)}</ul>
      {mayEdit ? (
        <>
          <p className="text-xs text-ink-2">{l.whatsapp === "off" ? "WhatsApp is off: after accepting, tell the transporter yourself." : "Accepting tells the transporter on WhatsApp that the load is theirs."}</p>
          <div className="flex flex-wrap items-start gap-2">
            <Button size="sm" variant="primary" disabled={busy} onClick={() => run(() => then(allotLoad({ loadId: l.id, transporterId: b.transporterId, trucks, rate: b.rate })))}>Accept offer</Button>
            <Ask label="Reject offer" danger run={(reason) => then(rejectOfferAction({ auctionId, transporterId: b.transporterId, reason }))} />
            <Button size="sm" variant="ghost" onClick={() => setOther(!other)}>{other ? "Hide other choices" : "Choose another or change the rate"}</Button>
          </div>
          <Alert>{error}</Alert>
        </>
      ) : <p className="text-md text-ink-3">Waiting for the Logistics team to accept or reject.</p>}
    </section>
  );
}

function Allot({ l, bids, left, then }: { l: LoadView; bids: Bid[]; left: number; then: Then }) {
  const [tp, setTp] = useState(bids[0].transporterId), bid = bids.find((b) => b.transporterId === tp) ?? bids[0];
  const [trucks, setTrucks] = useState(String(Math.min(left, bid.trucks))), [rate, setRate] = useState(String(bid.rate)), [reason, setReason] = useState("");
  const { busy, error, run } = useAct();
  const needsReason = bid !== bids[0] || Number(rate) !== bid.rate;
  const pick = (id: number) => { const b = bids.find((x) => x.transporterId === id)!; setTp(id); setTrucks(String(Math.min(left, b.trucks))); setRate(String(b.rate)); };
  return (
    <section>
      <Title>Accept another offer, or at another rate</Title>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void run(() => then(allotLoad({ loadId: l.id, transporterId: bid.transporterId, trucks: Number(trucks), rate: Number(rate), reason }))); }}>
        <div role="radiogroup" aria-label="Transporter" className="space-y-1">
          {bids.map((b) => <label key={b.transporterId} className="flex min-h-8 cursor-pointer items-center gap-2 text-md"><input type="radio" name="tp" className="size-4" checked={b.transporterId === bid.transporterId} onChange={() => pick(b.transporterId)} /><span className="flex-1">{b.name}</span><span className="num">{rupees(b.rate)}</span></label>)}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Trucks"><Input inputMode="numeric" value={trucks} onChange={(e) => setTrucks(e.target.value)} required /></Field>
          <Field label="Final rate per truck"><Input inputMode="numeric" value={rate} onChange={(e) => setRate(e.target.value)} required /></Field>
        </div>
        {needsReason && <Field label="Reason (not the lowest bid, or the rate is changed)"><Input value={reason} onChange={(e) => setReason(e.target.value)} required minLength={3} /></Field>}
        <Alert>{error}</Alert>
        <Button type="submit" variant="primary" disabled={busy}>Accept this offer</Button>
      </form>
    </section>
  );
}

function Fo({ l, x, mayEdit, then }: { l: LoadView; x: Allotment; mayEdit: boolean; then: Then }) {
  const [edit, setEdit] = useState(!x.fo), [fo, setFo] = useState(x.fo ?? "");
  const { busy, error, run } = useAct();
  if (x.fo && !edit) return <p className="mt-2 flex items-center gap-3 text-md">FO <b className="font-semibold">{x.fo}</b>{mayEdit && ["ALLOTMENT", "FO_TRUCK"].includes(l.stage) && <Button size="sm" onClick={() => setEdit(true)}>Change</Button>}</p>;
  if (!mayEdit) return <p className="mt-2 text-md text-ink-3">FO not made yet.</p>;
  return (
    <>
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 rounded-lg bg-sunken p-3 sm:grid-cols-3">
        <div className="col-span-full text-xs font-semibold text-ink-2">To enter in the ERP freight order</div>
        <Fact label="Transporter">{x.name}</Fact><Fact label="Reference no">{l.reqNo}</Fact><Fact label="Rate basis">Based on trip</Fact>
        <Fact label="Rate">{String(x.rate)}</Fact><Fact label="Quantity">{String(x.trucks)}</Fact><Fact label="Truck">{l.truckType}</Fact>
      </dl>
      <form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); void run(() => then(saveFoAction({ allotmentId: x.id, foNo: fo })), () => setEdit(false)); }}>
        <div className="min-w-48 flex-1"><Field label="FO number from the ERP"><Input value={fo} onChange={(e) => setFo(e.target.value)} required minLength={3} /></Field></div>
        <Button type="submit" variant="primary" disabled={busy}>Save FO</Button>
      </form>
      <div className="mt-2"><Alert>{error}</Alert></div>
    </>
  );
}

function Trucks({ x, mayEdit, then }: { x: Allotment; mayEdit: boolean; then: Then }) {
  const [truckNo, setTruck] = useState(""), [driverMobile, setDriver] = useState("");
  const { busy, error, run } = useAct();
  return (
    <div className="mt-3 space-y-2">
      {x.placements.map((p) => <div key={p.id} className="flex flex-wrap items-center gap-3 text-md"><b className="font-semibold">{p.truckNo}</b><a href={`tel:${p.driverMobile}`} className="num text-accent-ink">{p.driverMobile}</a><span className="text-xs text-ink-2">by {p.enteredBy}</span>{mayEdit && <Ask label="Remove truck" run={(reason) => then(removeTruckAction({ placementId: p.id, reason }))} />}</div>)}
      {mayEdit && x.placements.length < x.trucks && (
        <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); void run(() => then(addTruckAction({ allotmentId: x.id, truckNo, driverMobile })), () => { setTruck(""); setDriver(""); }); }}>
          <div className="min-w-36 flex-1"><Field label={`Truck number (${x.placements.length + 1} of ${x.trucks})`}><Input placeholder="WB37G6964" value={truckNo} onChange={(e) => setTruck(e.target.value)} required /></Field></div>
          <div className="min-w-36 flex-1"><Field label="Driver mobile"><Input inputMode="tel" value={driverMobile} onChange={(e) => setDriver(e.target.value)} required /></Field></div>
          <Button type="submit" disabled={busy}>Add truck</Button>
        </form>
      )}
      <Alert>{error}</Alert>
    </div>
  );
}

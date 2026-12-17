"use client";

import { ArrowRight } from "lucide-react";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Button, Input } from "@/components/table/ui";
import { Field } from "@/components/ui/field";
import { rupees } from "@/lib/freight/rules";
import type { TransporterView } from "@/lib/freight/views";
import { Countdown } from "../logistics/_auction-load";

class CallError extends Error { readonly status: number; constructor(status: number, message: string) { super(message); this.status = status; } }
async function call<T>(action: string, body?: unknown): Promise<T> {
  const r = await fetch(`/api/transporter/${action}`, body === undefined ? { cache: "no-store" } : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })
    .catch(() => { throw new CallError(0, "No internet connection. Try again."); });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new CallError(r.status, data.error ?? "Could not finish. Try again.");
  return data as T;
}
const why = (e: unknown) => (e instanceof Error ? e.message : "Could not finish. Try again.");

const BIG = "h-11 text-base"; // thumb size; 16px text so phones do not zoom in on a field
const Wrong = ({ children }: { children: string }) => (children ? <p role="alert" className="rounded-sm bg-bad-soft px-3 py-2 text-md text-bad">{children}</p> : null);
const Card = ({ children }: { children: ReactNode }) => <li className="edge space-y-3 rounded-lg bg-surface p-4">{children}</li>;

export function TransporterApp() {
  const [view, setView] = useState<TransporterView | null>(null), [state, setState] = useState<"wait" | "out" | "in">("wait"), [error, setError] = useState("");
  const load = useCallback(async () => {
    try {
      setView(await call<TransporterView>("loads"));
      setState("in");
      setError("");
    } catch (e) {
      if (e instanceof CallError && e.status === 401) { setView(null); setState("out"); } else setError(why(e));
    }
  }, []);
  useEffect(() => {
    const first = setTimeout(load, 0);
    const t = setInterval(() => document.visibilityState === "visible" && state === "in" && void load(), 4000);
    return () => { clearTimeout(first); clearInterval(t); };
  }, [load, state]);
  const leave = async () => { await call("logout", {}).catch(() => {}); await load(); };
  return (
    <div className="min-h-dvh flex-1 bg-canvas text-ink">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-xl items-center justify-between gap-3 px-4 py-3">
          <div className="min-w-0"><p className="font-semibold">Laser Group Freight Auction</p>{view && <p className="truncate text-xs text-ink-2">{view.transporter}, {view.mobile}</p>}</div>
          {view && <Button onClick={leave}>Sign out</Button>}
        </div>
      </header>
      <main className="mx-auto max-w-xl space-y-6 px-4 py-5">
        <Wrong>{error}</Wrong>
        {state === "wait" && !error && <p className="text-md text-ink-2">Loading</p>}
        {state === "out" && <SignIn onDone={load} />}
        {state === "in" && view && <Loads view={view} reload={load} />}
      </main>
    </div>
  );
}

function SignIn({ onDone }: { onDone: () => Promise<void> }) {
  const [mobile, setMobile] = useState(""), [code, setCode] = useState(""), [asked, setAsked] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const submit = async () => {
    setBusy(true);
    setError("");
    try {
      if (!asked) { await call("code", { mobile }); setAsked(true); } else { await call("login", { mobile, code }); await onDone(); }
    } catch (e) { setError(why(e)); } finally { setBusy(false); }
  };
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      <h1 className="text-xl font-semibold">Sign in to give your rate</h1>
      <Field label="Mobile number"><Input className={BIG} type="tel" inputMode="numeric" autoComplete="tel-national" value={mobile} onChange={(e) => setMobile(e.target.value)} readOnly={asked} required /></Field>
      {asked && (
        <>
          <p className="text-md text-ink-2">If this number is registered, a 6-digit code comes on WhatsApp. No code? Ask the Laser logistics team for it.</p>
          <Field label="6-digit code"><Input className={`${BIG} num tracking-widest`} inputMode="numeric" autoComplete="one-time-code" maxLength={6} autoFocus value={code} onChange={(e) => setCode(e.target.value)} required /></Field>
        </>
      )}
      <Wrong>{error}</Wrong>
      <Button type="submit" variant="primary" className="h-11 w-full text-base" disabled={busy}>{asked ? "Sign in" : "Continue"}</Button>
      {asked && <Button className="h-11 w-full" onClick={() => { setAsked(false); setCode(""); setError(""); }}>Change the number</Button>}
    </form>
  );
}

const Route = ({ from, to }: { from: string; to: string }) => <p className="flex flex-wrap items-center gap-x-2 text-base font-semibold">{from}<ArrowRight className="size-4 text-ink-3" aria-label="to" />{to}</p>;

function Loads({ view, reload }: { view: TransporterView; reload: () => Promise<void> }) {
  const open = view.auctions.filter((a) => a.open), over = view.auctions.filter((a) => !a.open && (a.myRank || a.rejected));
  return (
    <>
      {view.won.length > 0 && <section><h2 className="mb-2 text-lg font-semibold">Your loads</h2><ul className="space-y-3">{view.won.map((w) => <Won key={w.id} w={w} reload={reload} />)}</ul></section>}
      <section>
        <h2 className="mb-2 text-lg font-semibold">Open for rates</h2>
        {open.length ? <ul className="space-y-3">{open.map((a) => <Auction key={a.id} a={a} now={view.now} reload={reload} />)}</ul> : <p className="text-md text-ink-2">No load is open for you now. A new one shows here by itself.</p>}
      </section>
      {over.length > 0 && (
        <section>
          <h2 className="mb-2 text-lg font-semibold">Finished</h2>
          <ul className="space-y-3">{over.map((a) => <Card key={a.id}><Route from={a.loading} to={a.unloading} /><p className="text-md text-ink-2">{a.rejected ? "Laser did not accept your rate for this load." : `Your rate ${rupees(a.myRate!)}, rank ${a.myRank}. Laser now decides; if your rate is accepted, the load shows under Your loads.`}</p></Card>)}</ul>
        </section>
      )}
    </>
  );
}

function Auction({ a, now, reload }: { a: TransporterView["auctions"][number]; now: string; reload: () => Promise<void> }) {
  const [rate, setRate] = useState(""), [trucks, setTrucks] = useState(String(a.myTrucks ?? a.trucksNeeded)), [busy, setBusy] = useState(false), [error, setError] = useState(""), [saved, setSaved] = useState(false);
  const started = Date.parse(a.startsAt) <= Date.parse(now);
  const bid = async () => {
    setBusy(true);
    setError("");
    try { await call("bid", { auctionId: a.id, rate: Number(rate), trucks: Number(trucks) }); setRate(""); setSaved(true); } catch (e) { setError(why(e)); } finally { await reload(); setBusy(false); }
  };
  return (
    <Card>
      <div className="flex items-start justify-between gap-3">
        <Route from={a.loading} to={a.unloading || "(ask Laser)"} />
        <p className="shrink-0 text-right text-xs text-ink-2">{started ? "Ends in" : "Starts in"}<b className="block text-lg text-ink"><Countdown to={started ? a.endsAt : a.startsAt} now={now} /></b></p>
      </div>
      <p className="text-md text-ink-2">{[a.truckType, `${a.trucksNeeded} truck`, a.weightMt && `${a.weightMt} MT`, a.drums && `${a.drums} ${a.drumType} drums`, a.dalaLength && `dala ${a.dalaLength} ft`, a.item, a.requiredDate && `needed ${a.requiredDate}`].filter(Boolean).join(", ")}</p>
      {a.myRank && <p role="status" className={`rounded-sm px-3 py-2 text-md font-semibold ${a.myRank === 1 ? "bg-good-soft text-good" : "bg-warn-soft text-warn"}`}>{a.myRank === 1 ? "You are the lowest" : `Your rank is ${a.myRank}`}: {rupees(a.myRate!)} per truck</p>}
      {saved && !error && <p role="status" className="text-md text-good">Saved. Laser can see your rate. You can lower it until the time ends.</p>}
      {started && (
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void bid(); }}>
          <div className="flex gap-3">
            <div className="min-w-0 flex-1"><Field label={a.myRate ? `New rate per truck, below ${rupees(a.myRate)}` : "Your rate per truck (rupees)"}><Input className={BIG} inputMode="numeric" value={rate} onChange={(e) => setRate(e.target.value.replace(/\D/g, ""))} required /></Field></div>
            {a.trucksNeeded > 1 && <div className="w-24"><Field label="Trucks"><Input className={BIG} inputMode="numeric" value={trucks} onChange={(e) => setTrucks(e.target.value.replace(/\D/g, ""))} required /></Field></div>}
          </div>
          <Button type="submit" variant="primary" className="h-11 w-full text-base" disabled={busy || !rate}>{rate ? `Save rate ${rupees(Number(rate))}` : "Save rate"}</Button>
        </form>
      )}
      <Wrong>{error}</Wrong>
    </Card>
  );
}

function Won({ w, reload }: { w: TransporterView["won"][number]; reload: () => Promise<void> }) {
  const [truckNo, setTruck] = useState(""), [driverMobile, setDriver] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const add = async () => {
    setBusy(true);
    setError("");
    try { await call("truck", { allotmentId: w.id, truckNo, driverMobile }); setTruck(""); setDriver(""); } catch (e) { setError(why(e)); } finally { await reload(); setBusy(false); }
  };
  return (
    <Card>
      <Route from={w.loading} to={w.unloading} />
      <p className="text-md text-ink-2">{w.truckType}, {w.trucks} truck, needed {w.requiredDate}{w.fo && `, FO ${w.fo}`}</p>
      <p className="text-md [overflow-wrap:anywhere]">{w.unloadingAddress}</p>
      {w.placements.map((p) => <p key={p.truckNo} className="text-md"><b className="font-semibold">{p.truckNo}</b>, driver {p.driverMobile}</p>)}
      {w.placements.length < w.trucks && (
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void add(); }}>
          <Field label={`Truck number (${w.placements.length + 1} of ${w.trucks})`}><Input className={BIG} placeholder="WB37G6964" autoCapitalize="characters" value={truckNo} onChange={(e) => setTruck(e.target.value)} required /></Field>
          <Field label="Driver mobile number"><Input className={BIG} inputMode="numeric" value={driverMobile} onChange={(e) => setDriver(e.target.value)} required /></Field>
          <Button type="submit" variant="primary" className="h-11 w-full text-base" disabled={busy}>Save truck</Button>
        </form>
      )}
      <Wrong>{error}</Wrong>
    </Card>
  );
}

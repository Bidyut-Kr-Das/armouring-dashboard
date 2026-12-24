"use client";

import { Gavel, Mail, MessageCircle, Plus } from "lucide-react";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { ServerDataTable, type ServerDataTableProps } from "@/components/table/server-data-table";
import { Button, Input } from "@/components/table/ui";
import { useRouter } from "next/navigation";
import { Checkbox, Field, Input as BigInput, Select } from "@/components/ui/field";
import { Empty, ErrorNote, Skeleton } from "@/components/ui/feedback";
import { Sheet } from "@/components/ui/sheet";
import { AUCTION } from "@/lib/freight/rules";
import { parseDmy } from "@/lib/tender/logistics";
import type { StartView, TransporterDetail } from "@/lib/freight/views";
import type { TestNo, WhatsApp } from "@/lib/freight/whatsapp";
import type { Row } from "@/lib/tables/shared";
import { issueLoginCode, saveTransporterAction, saveWhatsappAction, sendTestAction, sendTestEmailAction, startAuction, type Result } from "./auction-actions";
import { LoadWindow } from "./_auction-load";
import { useLive } from "./_live";

/**
 * Reads one window's data and, with `every`, reads it again while the window is open. `live`: also at once on every change
 * (_live.ts); while that channel is open, polling slows to every 15 s, as a backup.
 */
export function useView<T>(path: string | null, every = 0, live = false) {
  const [got, setGot] = useState<{ path: string; data: T | null; error: string } | null>(null);
  const load = useCallback(async () => {
    if (!path) return;
    try {
      const r = await fetch(`/api/freight-auction/${path}`, { cache: "no-store" });
      const body = await r.json();
      if (!r.ok) throw new Error(body.error);
      setGot({ path, data: body as T, error: "" });
    } catch (e) {
      setGot((g) => ({ path, data: g?.path === path ? g.data : null, error: e instanceof Error && e.message ? e.message : "Could not load." }));
    }
  }, [path]);
  const connected = useLive(load, live && !!path);
  const gap = every && connected ? Math.max(every, 15_000) : every;
  useEffect(() => {
    const first = setTimeout(load, 0);
    const t = gap ? setInterval(() => document.visibilityState === "visible" && void load(), gap) : undefined;
    return () => { clearTimeout(first); clearInterval(t); };
  }, [load, gap]);
  const mine = got?.path === path ? got : null;
  return { data: mine?.data ?? null, error: mine?.error ?? "", reload: load };
}

/** Runs one action: `busy` while it runs, its refusal in `error`. */
export function useAct(done?: () => unknown) {
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const run = async <T,>(action: () => Promise<Result<T>>, after?: (data: T) => void) => {
    setBusy(true);
    setError("");
    try {
      const r = await action();
      if (r.ok) after?.(r.data);
      else setError(r.error);
      await done?.(); // also after a refusal: it is often because someone else changed the load
    } catch {
      setError("No connection, or your sign-in has ended. Reload the page.");
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run };
}

export const Alert = ({ children }: { children: ReactNode }) => (children ? <p role="alert" className="rounded-sm bg-bad-soft px-3 py-2 text-md text-bad">{children}</p> : null);

/** The row whose click opened a window (the shared table sends it as a window event). */
function useRowEvent(name: string, open: (row: Row) => void) {
  useEffect(() => {
    const on = (e: Event) => open((e as CustomEvent<Row>).detail);
    addEventListener(name, on);
    return () => removeEventListener(name, on);
  }, [name, open]);
}

/** A load's requirement date inside the From / To chosen above the table (blank bound = open); a load with no date only when no bound is set. */
const inDates = (requiredDate: string, from: string, to: string) => {
  if (!from && !to) return true;
  const d = parseDmy(requiredDate);
  return Boolean(d) && (!from || d >= from) && (!to || d <= to);
};

export function LoadsTable({ props, mayEdit, wa, companies, company, from: from0 = "", to: to0 = "" }: { props: ServerDataTableProps; mayEdit: boolean; wa: WhatsApp | null; companies: string[]; company: string; from?: string; to?: string }) {
  const router = useRouter();
  // The date range lives here: a change re-reads only the table's rows (fast), and the address keeps it for a reload.
  const [dates, setDates] = useState({ from: from0, to: to0 });
  const { from, to } = dates;
  /** The page address for a company and a Requirement date range: the table opens filtered by them. */
  const address = (v: { company: string; from: string; to: string }) => {
    const q = new URLSearchParams({ tab: "loads" });
    for (const k of ["company", "from", "to"] as const) if (v[k]) q.set(k, v[k]);
    return `?${q}`;
  };
  const go = (o: { company?: string; from?: string; to?: string }) => {
    const v = { company, from, to, ...o };
    if (o.company === undefined) {
      // dates only: no server round trip for the page, the table asks for its rows
      setDates({ from: v.from, to: v.to });
      window.history.replaceState(null, "", address(v));
    } else router.push(address(v));
  };
  const [load, setLoad] = useState<{ id: string; reqNo: string } | null>(null), [open, setOpen] = useState(false);
  const [start, setStart] = useState<number[] | null>(null), [starting, setStarting] = useState(false), [done, setDone] = useState(""), [waOpen, setWaOpen] = useState(false), [mailOpen, setMailOpen] = useState(false);
  const [picked, setPicked] = useState<number[]>([]); // loads ticked on the table, for Start auction (user, 23-Dec-26)
  const [picking, setPicking] = useState(false), [pickError, setPickError] = useState("");
  /** Ticks every New load (of the company chosen above the table), on every page of the table, not only the rows in view. */
  const pickAll = async () => {
    setPicking(true);
    setPickError("");
    try {
      const r = await fetch("/api/freight-auction/start", { cache: "no-store" });
      const body = (await r.json()) as StartView & { error?: string };
      if (!r.ok) throw new Error(body.error);
      setPicked(body.loads.filter((l) => (!company || l.company === company) && inDates(l.requiredDate, from, to)).map((l) => l.id));
    } catch {
      setPickError("Could not select the loads. Reload the page and try again.");
    } finally {
      setPicking(false);
    }
  };
  const show = useCallback((r: Row) => { setLoad({ id: String(r.id), reqNo: String(r.reqNo) }); setOpen(true); }, []);
  useRowEvent("freight-loads", show);
  const begin = (ids: number[]) => { setOpen(false); setDone(""); setStart(ids); setStarting(true); };
  return (
    <>
      <ServerDataTable
        {...props}
        range={{ requiredDate: { ge: from, le: to } }}
        rowActions={{ header: "", width: 110, first: true, cell: (r) => (
          <div className="flex items-center gap-2">
            {mayEdit && r.stage === "New" && (
              <input type="checkbox" className="size-4 shrink-0" aria-label={`Choose ${String(r.reqNo)} for the auction`} checked={picked.includes(Number(r.id))}
                onClick={(e) => e.stopPropagation()} onChange={(e) => setPicked((x) => toggle(x, Number(r.id), e.target.checked))} />
            )}
            <Button size="sm" onClick={(e) => { e.stopPropagation(); show(r); }}>Open</Button>
          </div>
        ) }}
        belowStats={(
          <div className="flex flex-wrap items-center gap-3">
            <Select aria-label="Company" value={company} onChange={(e) => go({ company: e.target.value })}>
              <option value="">All companies</option>
              {companies.map((c) => <option key={c} value={c}>{c}</option>)}
            </Select>
            {/* full-size date fields, as big as the Company list, in one marked group (user, 23-Dec-26: the filter was too small) */}
            <div role="group" aria-label="Requirement date filter" className={`flex flex-wrap items-center gap-2 rounded-lg border px-3 py-1.5 ${from || to ? "border-accent bg-accent-soft" : "border-line bg-surface"}`}>
              <span className="text-label font-semibold text-ink">Requirement date</span>
              <label className="flex items-center gap-1.5 text-label text-ink-2">From
                <BigInput type="date" aria-label="Requirement date from" className="w-48!" value={from} max={to || undefined} onChange={(e) => go({ from: e.target.value })} />
              </label>
              <label className="flex items-center gap-1.5 text-label text-ink-2">To
                <BigInput type="date" aria-label="Requirement date to" className="w-48!" value={to} min={from || undefined} onChange={(e) => go({ to: e.target.value })} />
              </label>
              {(from || to) && <Button size="sm" onClick={() => go({ from: "", to: "" })}>Clear dates</Button>}
            </div>
            {mayEdit && <>
            <Button variant="primary" icon={<Gavel className="size-3.5" aria-hidden />} onClick={() => begin(picked)}>{picked.length ? `Start auction (${picked.length} chosen)` : "Start auction"}</Button>
            <Button disabled={picking} onClick={() => void pickAll()}>{picking ? "Selecting" : "Select all"}</Button>
            <Button disabled={!picked.length} onClick={() => setPicked([])}>Clear all</Button>
            {pickError && <p role="alert" className="text-md text-bad">{pickError}</p>}
            {wa && <Button icon={<MessageCircle className="size-3.5" aria-hidden />} onClick={() => setWaOpen(true)}>WhatsApp: {WA[wa.mode].label}</Button>}
            <Button icon={<Mail className="size-3.5" aria-hidden />} onClick={() => setMailOpen(true)}>Test email</Button>
            {done && <p role="status" className="text-md text-good">{done}</p>}
            </>}
          </div>
        )}
      />
      <Sheet open={open} onClose={() => setOpen(false)} title={load?.reqNo ?? "Load"} width="75vw">
        {open && load && <LoadWindow key={load.id} id={load.id} mayEdit={mayEdit} onStart={(id) => begin([id])} />}
      </Sheet>
      <Sheet open={waOpen} onClose={() => setWaOpen(false)} title="WhatsApp to transporters" width="32rem">
        {waOpen && wa && <WhatsAppForm wa={wa} />}
      </Sheet>
      <Sheet open={mailOpen} onClose={() => setMailOpen(false)} title="Test email" width="32rem">
        {mailOpen && <TestEmailForm />}
      </Sheet>
      <Sheet open={starting} onClose={() => setStarting(false)} title="Start auction" width="75vw">
        {starting && start && <StartForm chosen={start} company={company} from={from} to={to} onDone={(m) => { setStarting(false); setPicked([]); setDone(m); }} />}
      </Sheet>
    </>
  );
}

const WA: Record<WhatsApp["mode"], { label: string; hint: string }> = {
  off: { label: "Off", hint: "No WhatsApp message is sent. Staff send the link and read out the login code themselves." },
  test: { label: "Test numbers only", hint: "Only the test numbers that are on get messages, and only they can be invited to an auction. No real transporter is told anything." },
  on: { label: "On", hint: "Every invited transporter gets the invitation, its login code and the result on WhatsApp." },
};

function WhatsAppForm({ wa }: { wa: WhatsApp }) {
  const [mode, setMode] = useState(wa.mode), [list, setList] = useState<TestNo[]>(wa.list), [said, setSaid] = useState("");
  const { busy, error, run } = useAct();
  const changed = mode !== wa.mode || JSON.stringify(list) !== JSON.stringify(wa.list);
  const edit = (i: number, part: Partial<TestNo>) => setList((x) => x.map((t, j) => (j === i ? { ...t, ...part } : t)));
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); setSaid(""); void run(() => saveWhatsappAction({ mode, list }), () => setSaid("Saved.")); }}>
      <div role="radiogroup" aria-label="WhatsApp messages" className="flex flex-wrap gap-1.5">
        {(Object.keys(WA) as WhatsApp["mode"][]).map((m) => (
          <button key={m} type="button" role="radio" aria-checked={m === mode} onClick={() => setMode(m)}
            className={`press ease-move inline-flex h-8 items-center rounded-full border px-4 text-label ${m === mode ? "border-accent bg-accent-soft font-semibold text-accent-ink" : "border-line bg-surface text-ink-2 hover:border-accent hover:text-accent-ink"}`}>{WA[m].label}</button>
        ))}
      </div>
      <p className="text-md text-ink-2">{WA[mode].hint}</p>
      <fieldset className="space-y-2">
        <legend className="mb-1 text-label font-semibold text-ink">Test numbers</legend>
        {list.length === 0 && <p className="text-md text-ink-3">No test number yet.</p>}
        {list.map((t, i) => (
          <div key={i} className="flex flex-wrap items-center gap-2">
            <Input type="tel" inputMode="numeric" placeholder="10-digit mobile" aria-label={`Test number ${i + 1}`} className="w-36" value={t.mobile} onChange={(e) => edit(i, { mobile: e.target.value })} />
            <Input placeholder="Name" aria-label={`Name of test number ${i + 1}`} className="w-36" value={t.name} onChange={(e) => edit(i, { name: e.target.value })} />
            <Checkbox label={t.on ? "On" : "Off"} checked={t.on} onChange={(e) => edit(i, { on: e.target.checked })} />
            <Button type="button" onClick={() => setList((x) => x.filter((_, j) => j !== i))}>Remove</Button>
          </div>
        ))}
        <Button type="button" onClick={() => setList((x) => [...x, { mobile: "", name: "", on: true }])}><Plus className="size-4" aria-hidden /> Add test number</Button>
      </fieldset>
      <Alert>{error}</Alert>
      {said && <p role="status" className="rounded-sm bg-good-soft px-3 py-2 text-md text-good">{said}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary" disabled={busy || !changed}>Save</Button>
        <Button type="button" disabled={busy || changed || wa.mode === "off" || !wa.tests.length} onClick={() => { setSaid(""); void run(() => sendTestAction(), (n) => setSaid(`Test message given to WhatsApp for ${n}.`)); }}>Send test message</Button>
      </div>
    </form>
  );
}

/** Sends one test email to any address, the same way the transporters' emails go (SMTP, or n8n while SMTP is not set). */
function TestEmailForm() {
  const [to, setTo] = useState(""), [said, setSaid] = useState("");
  const { busy, error, run } = useAct();
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); setSaid(""); void run(() => sendTestEmailAction(to), (r) => setSaid(`Test email sent to ${r.to} through ${r.via}. Check its inbox (and spam).`)); }}>
      <p className="text-md text-ink-2">The transporters&apos; emails (invitation, login code, offer accepted) go the same way. Write any address to check that mail goes out.</p>
      <Field label="Email address"><Input type="email" placeholder="name@company.com" value={to} onChange={(e) => setTo(e.target.value)} required /></Field>
      <Alert>{error}</Alert>
      {said && <p role="status" className="rounded-sm bg-good-soft px-3 py-2 text-md text-good">{said}</p>}
      <Button type="submit" variant="primary" disabled={busy || !to.trim()}>{busy ? "Sending" : "Send test email"}</Button>
    </form>
  );
}

const toggle = (list: number[], id: number, on: boolean) => (on ? [...list, id] : list.filter((x) => x !== id));
const whole = (s: string) => (s.trim() === "" ? NaN : Number(s));

function StartForm({ chosen, company, from = "", to = "", onDone }: { chosen: number[]; company: string; from?: string; to?: string; onDone: (message: string) => void }) {
  const { data, error, reload } = useView<StartView>("start");
  const [loads, setLoads] = useState(chosen), [out, setOut] = useState<number[]>([]);
  const [dates, setDates] = useState<Record<string, string>>({}); // requirement date set by hand at the start; untouched = the sheet's
  const [startIn, setStartIn] = useState(String(AUCTION.startInMin)), [gap, setGap] = useState(String(AUCTION.gapMin)), [mins, setMins] = useState(String(AUCTION.durationMin));
  const { busy, error: refused, run } = useAct();
  if (!data) return error ? <ErrorNote message={error} onRetry={reload} /> : <Skeleton rows={5} />;
  const invited = data.transporters.filter((t) => !out.includes(t.id)).map((t) => t.id); // all are invited until unticked
  const dateOf = (l: { id: number; requiredDate: string }) => dates[l.id] ?? parseDmy(l.requiredDate);
  const shownLoads = data.loads.filter((l) => (!company || l.company === company) && (inDates(l.requiredDate, from, to) || loads.includes(l.id)));
  /** One requirement date for every chosen load (user, 23-Dec-26); each load's own box can still be changed after. */
  const dateForAll = (v: string) => setDates((d) => ({ ...d, ...Object.fromEntries(loads.map((id) => [id, v])) }));
  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        void run(() => startAuction({ loadIds: loads, transporterIds: invited, startInMin: whole(startIn), gapMin: whole(gap), durationMin: whole(mins),
          dates: Object.fromEntries(data.loads.filter((l) => loads.includes(l.id)).map((l) => [String(l.id), dateOf(l)])) }),
          (r) => onDone(`${r.started} auction${r.started > 1 ? "s" : ""} started, ${r.invited} transporters invited.${data.whatsapp === "off" ? " Open the load to send them the link." : " WhatsApp messages are going out."}`));
      }}
    >
      <fieldset>
        <legend className="mb-1 text-label font-semibold text-ink">Loads ({loads.length} of {shownLoads.length})</legend>
        {(company || from || to) && <p className="mb-1 text-xs text-ink-2">Only the loads {company && `of ${company} `}{(from || to) && `with requirement date ${from ? `from ${from} ` : ""}${to ? `to ${to}` : ""}`}, as chosen above the table.</p>}
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <Button size="sm" onClick={() => setLoads(shownLoads.map((l) => l.id))}>Select all</Button>
          <Button size="sm" onClick={() => setLoads([])}>Clear all</Button>
          <label className="ml-auto flex items-center gap-2 text-label text-ink">Requirement date for all chosen
            <Input type="date" aria-label="Requirement date for all chosen loads" className="w-40" disabled={!loads.length}
              value={loads.length && loads.every((id) => dates[id] && dates[id] === dates[loads[0]]) ? dates[loads[0]] : ""}
              onChange={(e) => e.target.value && dateForAll(e.target.value)} />
          </label>
        </div>
        {shownLoads.length ? (
          <div className="edge max-h-[50vh] overflow-y-auto rounded-lg px-3 py-1">
            {shownLoads.map((l) => (
              <div key={l.id} className="flex flex-wrap items-center justify-between gap-x-3">
                <Checkbox checked={loads.includes(l.id)} onChange={(e) => setLoads((x) => toggle(x, l.id, e.target.checked))}
                  label={<span><b className="font-semibold">{l.reqNo}</b> <span className="text-ink-2">{l.company}</span> {l.loading} to {l.unloading || "(see address)"}, {l.truckType}, {l.trucksNeeded} truck{l.requiredDate ? `, sheet date ${l.requiredDate}` : ""}</span>} />
                {loads.includes(l.id) && (
                  <label className="flex items-center gap-2 text-xs text-ink-2">Requirement date
                    <Input type="date" aria-label={`Requirement date of ${l.reqNo}`} value={dateOf(l)} required className="w-40"
                      onChange={(e) => setDates((d) => ({ ...d, [l.id]: e.target.value }))} />
                  </label>
                )}
              </div>
            ))}
          </div>
        ) : <Empty>No new load is waiting.</Empty>}
      </fieldset>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Starts after (minutes)"><Input inputMode="numeric" value={startIn} onChange={(e) => setStartIn(e.target.value)} required /></Field>
        <Field label="Gap between loads (minutes)"><Input inputMode="numeric" value={gap} onChange={(e) => setGap(e.target.value)} required /></Field>
        <Field label="Runs for (minutes)"><Input inputMode="numeric" value={mins} onChange={(e) => setMins(e.target.value)} required /></Field>
      </div>
      <fieldset>
        <legend className="mb-1 text-label font-semibold text-ink">Transporters ({invited.length} of {data.transporters.length})</legend>
        <div className="mb-2 flex gap-2">
          <Button size="sm" onClick={() => setOut([])}>Choose all</Button>
          <Button size="sm" onClick={() => setOut(data.transporters.map((t) => t.id))}>Clear all</Button>
        </div>
        {data.transporters.length > 0 && (
          <div className="edge grid max-h-64 gap-x-4 overflow-y-auto rounded-lg px-3 py-1 sm:grid-cols-2">
            {data.transporters.map((t) => <Checkbox key={t.id} checked={!out.includes(t.id)} onChange={(e) => setOut((x) => toggle(x, t.id, !e.target.checked))} label={<span title={t.routes || undefined}>{t.name}{t.trusted && <span className="ml-1.5 text-xs text-good">Trusted</span>}</span>} />)}
          </div>
        )}
        {data.withoutMobile > 0 && <p className="mt-2 text-xs text-ink-2">{data.withoutMobile} transporters are not listed: they have no mobile number. Add it in the Transporters tab.</p>}
      </fieldset>
      {data.whatsapp !== "on" && <p className="rounded-sm bg-warn-soft px-3 py-2 text-md text-warn">{data.whatsapp === "test" ? "Test mode: only the test number is invited. Cancel the auction after your test, so the load is free again." : "WhatsApp to transporters is off: after starting, open the load and send the link yourself."}</p>}
      <Alert>{refused}</Alert>
      <Button type="submit" variant="primary" disabled={busy || !loads.length || !invited.length}>{busy ? "Starting" : "Start auction"}</Button>
    </form>
  );
}

export function TransportersTable({ props, mayEdit }: { props: ServerDataTableProps; mayEdit: boolean }) {
  const [at, setAt] = useState<{ id: string | null; name: string } | null>(null), [open, setOpen] = useState(false);
  const show = useCallback((r: Row) => { if (mayEdit) { setAt({ id: String(r.id), name: String(r.name) }); setOpen(true); } }, [mayEdit]);
  useRowEvent("freight-transporters", show);
  return (
    <>
      <ServerDataTable
        {...props}
        rowActions={mayEdit ? { header: "", width: 90, cell: (r) => <Button size="sm" onClick={(e) => { e.stopPropagation(); show(r); }}>Edit</Button> } : undefined}
        belowStats={mayEdit ? <Button icon={<Plus className="size-3.5" aria-hidden />} onClick={() => { setAt({ id: null, name: "New transporter" }); setOpen(true); }}>New transporter</Button> : undefined}
      />
      <Sheet open={open} onClose={() => setOpen(false)} title={at?.name ?? "Transporter"} width="60vw">
        {open && at && (at.id ? <EditTransporter key={at.id} id={at.id} onDone={() => setOpen(false)} /> : <TransporterForm key="new" onDone={() => setOpen(false)} />)}
      </Sheet>
    </>
  );
}

function EditTransporter({ id, onDone }: { id: string; onDone: () => void }) {
  const { data, error, reload } = useView<TransporterDetail>(`transporter?id=${id}`);
  return data ? <TransporterForm t={data} onDone={onDone} /> : error ? <ErrorNote message={error} onRetry={reload} /> : <Skeleton rows={5} />;
}

function TransporterForm({ t, onDone }: { t?: TransporterDetail; onDone: () => void }) {
  const [f, setF] = useState({ name: t?.name ?? "", trusted: t?.trusted ?? false, active: t?.active ?? true, routes: t?.routes ?? "", truckTypes: t?.truckTypes ?? "", remarks: t?.remarks ?? "" });
  const [contacts, setContacts] = useState<{ id?: number; name: string; mobile: string; email: string }[]>(t?.contacts.length ? t.contacts : [{ name: "", mobile: "", email: "" }]);
  const [code, setCode] = useState("");
  const save = useAct(), codes = useAct();
  const set = (i: number, patch: Partial<{ name: string; mobile: string; email: string }>) => setContacts((c) => c.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void save.run(() => saveTransporterAction({ ...f, id: t?.id, contacts: contacts.map(({ name, mobile, email }) => ({ name, mobile, email })) }), onDone); }}>
      <Field label="Name"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required /></Field>
      <fieldset className="space-y-2">
        <legend className="mb-1 text-label font-semibold text-ink">People who may give rates</legend>
        {contacts.map((c, i) => (
          <div key={i} className="flex flex-wrap items-center gap-2">
            <Input className="min-w-0 flex-1" aria-label={`Person ${i + 1}`} placeholder="Person" value={c.name} onChange={(e) => set(i, { name: e.target.value })} />
            <Input className="min-w-0 flex-1" aria-label={`Mobile number ${i + 1}`} placeholder="10-digit mobile" inputMode="tel" value={c.mobile} onChange={(e) => set(i, { mobile: e.target.value })} />
            <Input className="min-w-0 flex-1" aria-label={`Email ${i + 1}`} placeholder="Email" type="email" value={c.email} onChange={(e) => set(i, { email: e.target.value })} />
            {c.id && <Button size="sm" disabled={codes.busy} onClick={() => { setCode(""); void codes.run(() => issueLoginCode(c.id!), (r) => setCode(`Login code for ${c.mobile}: ${r.code}. Valid for ${r.minutes} minutes.`)); }}>Login code</Button>}
            <Button size="sm" variant="ghost" onClick={() => setContacts((x) => x.filter((_, j) => j !== i))}>Remove</Button>
          </div>
        ))}
        <Button size="sm" icon={<Plus className="size-3" aria-hidden />} onClick={() => setContacts((c) => [...c, { name: "", mobile: "", email: "" }])}>Add number</Button>
        {code && <p role="status" className="rounded-sm bg-good-soft px-3 py-2 text-md font-semibold text-good">{code}</p>}
        <Alert>{codes.error}</Alert>
      </fieldset>
      <Field label="Routes"><Input value={f.routes} onChange={(e) => setF({ ...f, routes: e.target.value })} /></Field>
      <Field label="Truck types"><Input value={f.truckTypes} onChange={(e) => setF({ ...f, truckTypes: e.target.value })} /></Field>
      <Field label="Remarks"><Input value={f.remarks} onChange={(e) => setF({ ...f, remarks: e.target.value })} /></Field>
      <div>
        <Checkbox label="Trusted: marked beside its name in the bids" checked={f.trusted} onChange={(e) => setF({ ...f, trusted: e.target.checked })} />
        <Checkbox label="Active" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} />
      </div>
      <Alert>{save.error}</Alert>
      <Button type="submit" variant="primary" disabled={save.busy}>{save.busy ? "Saving" : "Save"}</Button>
    </form>
  );
}

export const HistoryTable = ({ props }: { props: ServerDataTableProps }) => <ServerDataTable {...props} />;

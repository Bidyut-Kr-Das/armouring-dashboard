"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { tableUrl } from "@/lib/tables/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { SubGrid, type SubGridColumn } from "@/components/table/sub-grid";
import { ServerDataTable, type ServerDataTableProps } from "@/components/table/server-data-table";
import type { Row } from "@/lib/tables/shared";
import { deskLinks } from "@/lib/flow/types";
import { checkMailNowAction, createFromMailAction, ignoreMailAction, linkMailAction, type MailActionResponse } from "./actions";
import { editEnquiry } from "./docket/actions";

const link = "font-medium text-accent-ink hover:underline";
const str = (v: Row[string] | undefined) => (v === null || v === undefined ? "" : String(v));
const DocketLink = ({ docket }: { docket: string }) => (docket ? <Link href={deskLinks.enquiry(docket)} className={link}>{docket}</Link> : <>–</>);

/**
 * The enquiry list with laser-tender's edits in its rows (app/page.tsx:1652-1960): Allocated To from the assignee names – permanent
 * once set, and the same party's other unallocated dockets follow – Status, Email, Subject and Contact as text, Reverse Auction and
 * Lost / Still Scope as choices ("Awarded" comes from the contract, so it is not a choice). `clear` = the choice that empties a cell.
 * `mayCost`: "Draft costing" on each row (app/page.tsx:2034-2046, the admin only there) – opens the docket's costing page, which has the run button.
 */
export function EnquiriesTable({ props, assignees, clear, mayCost }: { props: ServerDataTableProps; assignees: string[]; clear: string; mayCost: boolean }) {
  return (
    <ServerDataTable
      {...props}
      expand={docketItems(mayCost)}
      cells={DOCKET_CELL}
      edit={{
        key: "docketNumber",
        options: { allocatedTo: assignees },
        locked: (r, c) => (c === "allocatedTo" ? !!str(r.allocatedTo).trim() : c === "tenderPurchase" ? r.createdIn !== "App" : c === "lostStillScope" && r.lostStillScope === "Awarded"),
        refresh: ["allocatedTo", "reverseAuction", "lostStillScope", "tenderPurchase", "status"],
        save: async (docket, field, value) => {
          const r = await editEnquiry(docket, field, value === clear || value === "" ? null : value);
          return r.success ? null : (r.error ?? "Could not save the change.");
        },
      }}
    />
  );
}

/** "Created in the dashboard" (laser-tender app/enquiries/new/page.tsx:25-30): the docket opens its edit page. */
export function NewEnquiriesTable({ props }: { props: ServerDataTableProps }) {
  return <ServerDataTable {...props} cells={{ docket: (r) => <DocketLink docket={str(r.docket)} /> }} />;
}

/** "Item lines" (laser-tender app/enquiries/[docket]/edit/page.tsx:142-172): Edit on dashboard-owned lines only. */
export function ItemLinesTable({ props, base, mayWrite }: { props: ServerDataTableProps; base: string; mayWrite: boolean }) {
  return (
    <ServerDataTable
      {...props}
      rowActions={{
        header: "",
        width: 80,
        cell: (r) =>
          mayWrite && r.master === "dashboard" ? (
            <Link href={`${base}?item=${r.id}`} className={link}>
              Edit<span className="sr-only"> line #{String(r.id)}</span>
            </Link>
          ) : null,
      }}
    />
  );
}

// ---------------------------------------------------------------- enquiry mails (laser-tender components/MailActions.tsx)
function useRun() {
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<MailActionResponse>) =>
    start(async () => {
      const res = await fn();
      setMessage(res.success ? { ok: true, text: res.message ?? "Done" } : { ok: false, text: res.error ?? "Could not do that" });
    });
  return { message, pending, run };
}

const Msg = ({ m }: { m: { ok: boolean; text: string } | null }) =>
  m ? (
    <span role={m.ok ? "status" : "alert"} className={`text-caption ${m.ok ? "text-ink-2" : "text-critical"}`}>
      {m.text}
    </span>
  ) : null;

/** laser-tender components/MailActions.tsx:20. Reads the feed now instead of waiting for the next scheduled run. */
export function CheckMailButton() {
  const { message, pending, run } = useRun();
  return (
    <span className="flex flex-wrap items-center gap-2">
      <Button loading={pending} onClick={() => run(checkMailNowAction)}>
        {pending ? "Checking mail..." : "Check mail now"}
      </Button>
      <Msg m={message} />
    </span>
  );
}

/** laser-tender components/MailActions.tsx:31. What a person can do with a mail that has no enquiry yet; `candidates` are dockets it may belong to. */
function MailActions({ threadId, subject, candidates }: { threadId: string; subject: string; candidates: string[] }) {
  const { message, pending, run } = useRun();
  const [docket, setDocket] = useState(candidates[0] ?? "");
  return (
    <div className="flex min-w-[300px] flex-col gap-1">
      <div className="flex flex-wrap items-center gap-1">
        <Input value={docket} onChange={(e) => setDocket(e.target.value)} placeholder="ENQ-..." aria-label={`Docket to link "${subject}" to`} list={`cand-${threadId}`} className="h-8 w-[150px]" />
        <datalist id={`cand-${threadId}`}>
          {candidates.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
        <Button className="h-8" disabled={pending || !docket.trim()} onClick={() => run(() => linkMailAction(threadId, docket))}>
          Link
        </Button>
        <Button className="h-8" disabled={pending} onClick={() => run(() => createFromMailAction(threadId))}>
          Create enquiry
        </Button>
        <Button className="h-8" disabled={pending} onClick={() => run(() => ignoreMailAction(threadId))}>
          Ignore
        </Button>
      </div>
      {pending ? <span className="text-caption text-ink-2">Working...</span> : <Msg m={message} />}
    </div>
  );
}

const ACTIONABLE = new Set(["To review", "Waiting", "Ignored"]); // laser-tender app/enquiries/mails/page.tsx:53

/** The enquiry-mails table (tq-enquiry-mails) with laser-tender's cells: attachment links, docket link, actions. */
export function MailTable({ props, mayWrite }: { props: ServerDataTableProps; mayWrite: boolean }) {
  return (
    <ServerDataTable
      {...props}
      cells={{
        // laser-tender app/enquiries/mails/page.tsx:42-50: one link per attachment, only https links
        files: (r) => {
          const names = str(r.files).split(",").map((s) => s.trim()).filter(Boolean);
          const links = str(r.links).split(",").map((s) => s.trim());
          return names.length ? (
            <span className="flex flex-col">
              {names.map((n, i) =>
                /^https:\/\//.test(links[i] ?? "") ? (
                  <a key={i} href={links[i]} target="_blank" rel="noopener noreferrer" className={link}>
                    {n}
                  </a>
                ) : (
                  <span key={i}>{n}</span>
                ),
              )}
            </span>
          ) : (
            "–"
          );
        },
        enquiry: (r) => <DocketLink docket={str(r.enquiry)} />,
      }}
      rowActions={
        mayWrite
          ? {
              header: "Actions",
              width: 340,
              cell: (r) => {
                if (!ACTIONABLE.has(str(r.status))) return null;
                let candidates: string[] = [];
                try {
                  const c = JSON.parse(str(r.candidates) || "[]");
                  if (Array.isArray(c)) candidates = c.map(String);
                } catch {}
                return <MailActions threadId={str(r.threadId)} subject={str(r.subject)} candidates={candidates} />;
              },
            }
          : undefined
      }
    />
  );
}

/* ------------------------- Item lines under a docket ------------------------ */
// Puja, 15-Dec-26: the Smartsheet item list is a collapsible row under its docket in the Enquiries list. During the parallel
// run each line also shows the item Smartsheet proposed for the same line, and whether the two agree (table tq-item-compare).
type ItemLine = { id: string; partyItemName: string | null; appItem: string | null; smartsheetItem: string | null; match: string | null; qty: number | null; unit: string | null; stdLength: string | null; howProposed: string | null; whyDifferent: string | null; priceExGst: number | null };
const MATCH_TONE: Record<string, string> = { Same: "bg-good-soft text-good", Different: "bg-critical-soft text-critical" };
type DocLine = { id: string; gtpRequired: string; csdRequired: string; ddRequired: string; gtpStatus: string | null; gtpNote: string | null; csdStatus: string | null; ddStatus: string | null; sunilDocket: string | null; sunilFile: string | null; sunilFileId: string | null };
const DOC_TONE: Record<string, string> = { GENERATED: "bg-good-soft text-good", GENERATING: "bg-accent-soft text-accent-ink", FAILED: "bg-critical-soft text-critical", "NOT BUILT": "bg-warning-soft text-warning" };
const DOCS = [["GTP", "gtpRequired", "gtpStatus", "GTP"], ["CSD", "csdRequired", "csdStatus", "CSD"], ["DD", "ddRequired", "ddStatus", "Drum drawing"]] as const;

/** One line's GTP, CSD or drum drawing cell: a button only where the document is required; the click makes it (Puja, 15-Dec-26). */
function DocCell({ d, kind, onDone }: { d: DocLine | undefined; kind: (typeof DOCS)[number]; onDone: () => void }) {
  const [busy, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const [k, req, st, label] = kind;
  if (!d) return null;
  if (d[req] !== "Required") return <span className="text-ink-2">Not required</span>;
  const make = () => start(async () => {
    const r = await fetch("/api/enquiry/item-doc", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ itemId: d.id, kind: k }) });
    const j = (await r.json().catch(() => ({}))) as { note?: string; error?: string };
    setMsg(j.error ?? j.note ?? null);
    onDone();
  });
  return (
    <div className="grid justify-items-start gap-1">
      {d[st] && <span className={`rounded-full px-2 py-0.5 ${DOC_TONE[d[st]!] ?? "bg-(--row-hover-bg) text-ink-2"}`}>{d[st]}</span>}
      <Button variant="secondary" loading={busy} disabled={d[st] === "GENERATING"} onClick={make}>{d[st] ? `Make ${label} again` : `Make ${label}`}</Button>
      {msg && <span className="text-ink-2">{msg}</span>}
    </div>
  );
}

type PvLine = { id: string; offerBasis: string | null; basisFrom: string | null; pvFormula: string | null; baseDate: string | null; baseDateSource: string | null; pvTerms: string | null; pvIndexRule: string | null; pvCeiling: number | null; baseDateCheck: string | null };
type DocketMail = { threadId: string; mailDate: string | null; status: string | null; from: string | null; subject: string | null; files: string | null };
/** Rows of one table for one docket (its docket column), page 1 of 100: the dropdown's extra parts, empty on failure. */
const docketRows = <T,>(table: string, column: string, docket: string, signal: AbortSignal): Promise<T[]> =>
  fetch(tableUrl(table, { machine: "FLOW", key: "", page: 1, size: 100, sort: null, dir: "asc", q: "", filters: { [column]: [docket] }, text: {}, range: {} }), { signal })
    .then((r) => (r.ok ? r.json() : { rows: [] }))
    .then((j: { rows?: T[] }) => j.rows ?? [], () => []);

/** The docket's enquiry mails (tq-enquiry-mails), under its item lines. */
function DocketMails({ mails }: { mails: DocketMail[] }) {
  if (!mails.length) return <p className="text-label text-ink-2">No enquiry mails linked to this docket.</p>;
  return (
    <div role="list" aria-label="Enquiry mails" className="grid gap-1 text-label">
      <p className="font-medium text-ink-2">Enquiry mails</p>
      {mails.map((m) => (
        <div role="listitem" key={m.threadId} className="grid grid-cols-[9rem_minmax(10rem,1fr)_minmax(14rem,2fr)_minmax(10rem,1fr)] gap-3 rounded-sm bg-surface px-2 py-1.5">
          <span className="text-ink-2">{m.mailDate ?? "–"}</span>
          <span>{m.from ?? "–"}</span>
          <span>{m.subject ?? "–"}</span>
          <span className="text-ink-2">{m.files || "No files"}</span>
        </div>
      ))}
    </div>
  );
}

type DocketFile = { id: string; file: string; kind: string | null; attachedTo: string; item: string | null; source: string; href: string };
type StatusEntry = { id: string; kind: string; text: string | null; why: string | null; by: string | null; at: string };

/** Status history, newest first, with the AI next step after each status pair (Puja, 15-Dec-26). */
function StatusHistory({ entries }: { entries: StatusEntry[] }) {
  if (!entries.length) return null;
  return (
    <div className="grid gap-0.5">
      <span className="text-ink-2">Status history:</span>
      {entries.slice(0, 12).map((h) => (
        <span key={h.id} className={h.kind === "Status" ? "" : "text-accent-ink"}>
          <span className="text-ink-2">{h.at}{h.by && h.kind === "Status" ? `, ${h.by}` : ""}: </span>
          {h.kind === "Status" ? (h.text ?? "(cleared)") : <>Next step (AI): {h.text}{h.why && <span className="text-ink-2"> ({h.why})</span>}</>}
        </span>
      ))}
    </div>
  );
}

/** The docket's own part, nested under it (Puja, 15-Dec-26): price basis, RM rates, every attachment (Smartsheet ones annexed), costing. */
function DocketPart({ r, files, history, mayCost }: { r: Row; files: DocketFile[]; history: StatusEntry[]; mayCost: boolean }) {
  const docket = str(r.docketNumber);
  const att = str(r.attachment);
  return (
    <div className="grid gap-1 rounded-sm bg-surface px-2 py-1.5 text-label">
      <div className="flex flex-wrap gap-x-6 gap-y-1">
        <span><span className="text-ink-2">Price basis: </span>{str(r.priceBasis) || "–"}</span>
        <span><span className="text-ink-2">Raw materials / rate (Rs/kg): </span>{str(r.rawMaterials) || "–"}</span>
        <span><span className="text-ink-2">CVA value: </span>{str(r.cvaValue) || "–"}</span>
        {str(r.notCostedWhy) && <span className="text-warning">Not costed yet: {str(r.notCostedWhy)}</span>}
        {mayCost && docket && <Link href={deskLinks.costing(docket)} className={link}>Draft costing<span className="sr-only"> of {docket}</span></Link>}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <span className="text-ink-2">Docket attachments ({files.length + (att ? 1 : 0)}):</span>
        {att && (/^https?:\/\//i.test(att) ? <a className={link} href={att} target="_blank" rel="noreferrer">Enquiry attachment</a> : <span>{att}</span>)}
        {files.map((f) => (
          <a key={f.id} className={link} href={f.href} target="_blank" rel="noreferrer" title={`${f.source}${f.kind ? `, ${f.kind}` : ""}`}>
            {f.source === "Sunilji GTP" ? `Sunilji's GTP: ${f.file}` : f.file}
          </a>
        ))}
        {!att && !files.length && <span className="text-ink-2">none</span>}
      </div>
      <StatusHistory entries={history} />
    </div>
  );
}

function DocketItems({ r, mayCost }: { r: Row; mayCost: boolean }) {
  const docket = str(r.docketNumber);
  const [files, setFiles] = useState<DocketFile[]>([]);
  const [history, setHistory] = useState<StatusEntry[]>([]);
  useEffect(() => {
    const ac = new AbortController();
    docketRows<DocketFile>("tq-docket-attachments", "docket", docket, ac.signal).then(setFiles);
    docketRows<StatusEntry>("tq-status-history", "docket", docket, ac.signal).then(setHistory);
    return () => ac.abort();
  }, [docket]);
  const [lines, setLines] = useState<ItemLine[] | null>(null);
  const [pv, setPv] = useState<Map<string, PvLine>>(new Map());
  const [mails, setMails] = useState<DocketMail[]>([]);
  const [docs, setDocs] = useState<Map<string, DocLine>>(new Map());
  const [failed, setFailed] = useState(false);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const ac = new AbortController();
    const du = tableUrl("tq-item-docs", { machine: "FLOW", key: "", page: 1, size: 100, sort: null, dir: "asc", q: "", filters: { docket: [docket] }, text: {}, range: {} });
    fetch(du, { signal: ac.signal })
      .then((r) => (r.ok ? r.json() : { rows: [] }))
      .then((j: { rows?: DocLine[] }) => setDocs(new Map((j.rows ?? []).map((d) => [String(d.id), d]))))
      .catch(() => {});
    return () => ac.abort();
  }, [docket, tick]);
  useEffect(() => {
    const ac = new AbortController();
    docketRows<PvLine>("tq-pv-terms", "docket", docket, ac.signal).then((r) => setPv(new Map(r.map((x) => [String(x.id), x]))));
    docketRows<DocketMail>("tq-enquiry-mails", "enquiry", docket, ac.signal).then(setMails);
    return () => ac.abort();
  }, [docket]);
  useEffect(() => {
    const ac = new AbortController();
    const url = tableUrl("tq-item-compare", { machine: "FLOW", key: "", page: 1, size: 100, sort: null, dir: "asc", q: "", filters: { docket: [docket] }, text: {}, range: {} });
    fetch(url, { signal: ac.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((j: { rows?: ItemLine[] }) => setLines(j.rows ?? []))
      .catch((e) => { if ((e as Error).name !== "AbortError") setFailed(true); });
    return () => ac.abort();
  }, [docket]);
  const part = <DocketPart r={r} files={files.filter((f) => f.attachedTo !== "Item line")} history={history} mayCost={mayCost} />;
  if (failed) return <div className="grid gap-2">{part}<p className="text-label text-critical">Could not load the item lines.</p></div>;
  if (!lines) return <div className="grid gap-2">{part}<p className="text-label text-ink-2">Loading item lines</p></div>;
  if (!lines.length)
    return (
      <div className="grid gap-3">
        {part}
        <p className="text-label text-ink-2">No item lines on this docket yet.</p>
        <DocketMails mails={mails} />
      </div>
    );
  const parallel = lines.some((l) => l.smartsheetItem || (l.match && l.match !== "Smartsheet docket"));
  const lineFiles = (id: string) => files.filter((f) => f.attachedTo === "Item line" && f.item != null && lines.find((l) => l.id === id)?.partyItemName === f.item);
  const refresh = () => setTick((t) => t + 1);
  // One row per party item line, each requirement in its own column (Puja, 15-Dec-26).
  const columns: SubGridColumn<ItemLine>[] = [
    { id: "n", header: "#", width: "2.5rem", cell: (_l, i) => <span className="text-ink-2">{i + 1}</span> },
    { id: "party", header: "Party item", width: "minmax(16rem,2.4fr)", cell: (l) => l.partyItemName },
    { id: "qty", header: "Qty", width: "minmax(5rem,0.5fr)", align: "right", cell: (l) => (l.qty == null ? null : `${l.qty} ${l.unit ?? ""}`) },
    { id: "erp", header: "ERP item (proposed)", width: "minmax(14rem,2fr)", cell: (l) => (l.appItem ? <span title={l.howProposed ?? undefined}>{l.appItem}{l.howProposed?.startsWith("auto:") ? <span className="text-ink-2"> (auto)</span> : null}</span> : <span className="text-ink-2">Not proposed yet</span>) },
    { id: "std", header: "Std length (m)", width: "minmax(5rem,0.5fr)", align: "right", cell: (l) => l.stdLength },
    ...(parallel ? [{ id: "ss", header: "Smartsheet item", width: "minmax(14rem,1.6fr)", cell: (l: ItemLine) => (
      <div className="grid justify-items-start gap-1">{l.smartsheetItem ?? <span className="text-ink-2">-</span>}
        {l.match && l.match !== "Smartsheet docket" && <span className={`rounded-full px-2 py-0.5 ${MATCH_TONE[l.match] ?? "bg-warning-soft text-warning"}`}>{l.match}</span>}</div>) }] : []),
    { id: "basis", header: "Offer basis", width: "minmax(6rem,0.6fr)", cell: (l) => pv.get(String(l.id))?.offerBasis },
    { id: "base", header: "Base date", width: "minmax(7rem,0.8fr)", cell: (l) => { const p = pv.get(String(l.id)); if (!p || p.offerBasis !== "VARIABLE") return null; return <span title={p.baseDateSource ?? undefined}>{p.baseDate ?? <span className="text-warning">Not found{p.baseDateCheck ? ` (${p.baseDateCheck})` : ""}</span>}</span>; } },
    { id: "formula", header: "PV formula", width: "minmax(6rem,0.6fr)", cell: (l) => pv.get(String(l.id))?.pvFormula },
    { id: "terms", header: "PV terms / index rule", width: "minmax(10rem,1fr)", cell: (l) => { const p = pv.get(String(l.id)); return [p?.pvTerms, p?.pvIndexRule].filter(Boolean).join(" / ") || null; } },
    { id: "ceil", header: "Ceiling %", width: "minmax(5rem,0.5fr)", align: "right", cell: (l) => { const p = pv.get(String(l.id)); return p?.offerBasis === "VARIABLE" ? (p.pvCeiling != null ? String(p.pvCeiling) : "None") : null; } },
    { id: "price", header: "Draft price ex GST", width: "minmax(7rem,0.7fr)", align: "right", cell: (l) => (l.priceExGst == null ? null : l.priceExGst.toLocaleString("en-IN", { maximumFractionDigits: 2 })) },
    ...DOCS.map((kind) => ({ id: kind[0], header: kind[3], width: "minmax(9rem,0.9fr)", cell: (l: ItemLine) => <DocCell d={docs.get(String(l.id))} kind={kind} onDone={refresh} /> })),
    { id: "files", header: "Line files", width: "minmax(9rem,1fr)", cell: (l) => { const f = lineFiles(l.id); return f.length ? <div className="grid gap-0.5">{f.map((x) => <a key={x.id} className={link} href={x.href} target="_blank" rel="noreferrer">{x.file}</a>)}</div> : null; } },
  ];
  return (
    <div className="grid gap-2 text-label">
      {part}
      <SubGrid label={`Item lines of ${docket}`} columns={columns} lines={lines} lineKey={(l) => String(l.id)} below={(l) => (parallel && l.whyDifferent ? l.whyDifferent : null)} />
      <DocketMails mails={mails} />
    </div>
  );
}

/** Docket number with its parallel docket under it, in one column (Puja, 15-Dec-26). */
const DOCKET_CELL = {
  docketNumber: (r: Row) => (
    <div className="grid gap-0.5">
      <span>{str(r.docketNumber)}</span>
      {str(r.parallelDocket) && <span className="text-label text-ink-2">{r.createdIn === "App" ? "Smartsheet" : "App"}: {str(r.parallelDocket)}</span>}
    </div>
  ),
};

const docketItems = (mayCost: boolean) => ({ label: "docket details", render: (r: Row) => <DocketItems r={r} mayCost={mayCost} /> });
const DOCKET_ITEMS = docketItems(false);

/** The enquiry list for those who may not edit it: the same collapsible item lines, no edits. */
export function EnquiriesReadTable({ props }: { props: ServerDataTableProps }) {
  return <ServerDataTable {...props} expand={DOCKET_ITEMS} cells={DOCKET_CELL} />;
}

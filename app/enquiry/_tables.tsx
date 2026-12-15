"use client";

import Link from "next/link";
import { useEffect, useState, useTransition, type ReactNode } from "react";
import { tableUrl } from "@/lib/tables/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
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
export function EnquiriesTable({ props, assignees, clear, mayCost, belowStats }: { props: ServerDataTableProps; assignees: string[]; clear: string; mayCost: boolean; belowStats?: ReactNode }) {
  return (
    <ServerDataTable
      {...props}
      belowStats={belowStats}
      expand={docketItems(mayCost)}
      cells={{ ...DOCKET_CELL, ...docCells }}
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

type PvRow = PvLine & { item: string | null };

/** A variable docket's PV terms per line (Puja, 15-Dec-26): shown only when a line is VARIABLE; a firm docket shows nothing. */
function DocketPv({ rows }: { rows: PvRow[] }) {
  const variable = rows.filter((p) => p.offerBasis === "VARIABLE");
  if (!variable.length) return null;
  return (
    <div className="grid gap-0.5">
      <span className="text-ink-2">Price variation (variable lines):</span>
      {variable.map((p, i) => (
        <span key={p.id}>
          <span className="text-ink-2">{i + 1}. {p.item ?? "Line"}: </span>
          base date <span title={p.baseDateSource ?? undefined}>{p.baseDate ?? <span className="text-warning">not found{p.baseDateCheck ? ` (${p.baseDateCheck})` : ""}</span>}</span>
          {" · "}formula {p.pvFormula ?? "not stated"}
          {(p.pvTerms || p.pvIndexRule) && <> · {[p.pvTerms, p.pvIndexRule].filter(Boolean).join(" / ")}</>}
          {" · "}ceiling {p.pvCeiling != null ? `${p.pvCeiling} %` : "none"}
        </span>
      ))}
    </div>
  );
}

/** Under an opened docket, after its lines: the docket's own details, attachments, status history and enquiry mails. */
function DocketPanel({ r, mayCost }: { r: Row; mayCost: boolean }) {
  const docket = str(r.docketNumber);
  const [files, setFiles] = useState<DocketFile[]>([]);
  const [history, setHistory] = useState<StatusEntry[]>([]);
  const [mails, setMails] = useState<DocketMail[]>([]);
  const [pv, setPv] = useState<PvRow[]>([]);
  useEffect(() => {
    const ac = new AbortController();
    docketRows<PvRow>("tq-pv-terms", "docket", docket, ac.signal).then(setPv);
    docketRows<DocketFile>("tq-docket-attachments", "docket", docket, ac.signal).then(setFiles);
    docketRows<StatusEntry>("tq-status-history", "docket", docket, ac.signal).then(setHistory);
    docketRows<DocketMail>("tq-enquiry-mails", "enquiry", docket, ac.signal).then(setMails);
    return () => ac.abort();
  }, [docket]);
  return (
    <div className="grid gap-2 text-label">
      <DocketPart r={r} files={files} history={history} mayCost={mayCost} />
      <DocketPv rows={pv} />
      <DocketMails mails={mails} />
    </div>
  );
}

/** An opened docket's item lines as rows in the list's own columns (Puja, 15-Dec-26): each line with its own fields. */
async function loadLines(r: Row): Promise<Row[]> {
  const docket = str(r.docketNumber);
  const ac = new AbortController();
  const [lines, pv, docs, files] = await Promise.all([
    docketRows<ItemLine>("tq-item-compare", "docket", docket, ac.signal),
    docketRows<PvLine>("tq-pv-terms", "docket", docket, ac.signal),
    docketRows<DocLine>("tq-item-docs", "docket", docket, ac.signal),
    docketRows<DocketFile>("tq-docket-attachments", "docket", docket, ac.signal),
  ]);
  const pvBy = new Map(pv.map((x) => [String(x.id), x]));
  const docBy = new Map(docs.map((x) => [String(x.id), x]));
  return lines.map((l): Row => {
    const p = pvBy.get(String(l.id));
    const d = docBy.get(String(l.id));
    const lineFiles = files.filter((f) => f.attachedTo === "Item line" && f.item != null && f.item === l.partyItemName);
    return {
      __child: true, __doc: d as unknown as Row[string], __files: JSON.stringify(lineFiles.map((f) => [f.file, f.href])),
      docketNumber: docket,
      linePartyItem: l.partyItemName, lineQty: l.qty == null ? null : `${l.qty} ${l.unit ?? ""}`.trim(),
      lineErpItem: l.appItem ? `${l.appItem}${l.howProposed?.startsWith("auto:") ? " (auto)" : ""}` : null, lineStdLength: l.stdLength,
      lineOfferBasis: p?.offerBasis ?? null,
      linePrice: l.priceExGst == null ? null : l.priceExGst.toLocaleString("en-IN", { maximumFractionDigits: 2 }),
      lineGtp: d?.gtpStatus ?? d?.gtpRequired ?? null, lineCsd: d?.csdStatus ?? d?.csdRequired ?? null, lineDd: d?.ddStatus ?? d?.ddRequired ?? null,
    } as Row;
  });
}

/** The GTP / CSD / drum drawing cell of a line row: the Make button where required; the docket row shows its lines' words. */
const docCells = Object.fromEntries(DOCS.map((kind) => [
  kind[0] === "GTP" ? "lineGtp" : kind[0] === "CSD" ? "lineCsd" : "lineDd",
  (r: Row) => (r.__child ? <DocCell d={r.__doc as unknown as DocLine | undefined} kind={kind} onDone={() => {}} /> : <span>{str(r[kind[0] === "GTP" ? "lineGtp" : kind[0] === "CSD" ? "lineCsd" : "lineDd"])}</span>),
])) as Record<string, (r: Row) => ReactNode>;

/** Docket number with its parallel docket under it, in one column (Puja, 15-Dec-26). */
const DOCKET_CELL = {
  docketNumber: (r: Row) => r.__child ? null : (
    <div className="grid gap-0.5">
      <span>{str(r.docketNumber)}</span>
      {str(r.parallelDocket) && <span className="text-label text-ink-2">{r.createdIn === "App" ? "Smartsheet" : "App"}: {str(r.parallelDocket)}</span>}
    </div>
  ),
};

const docketItems = (mayCost: boolean) => ({ label: "item lines and docket details", children: loadLines, render: (r: Row) => <DocketPanel r={r} mayCost={mayCost} /> });
const DOCKET_ITEMS = docketItems(false);

/** The enquiry list for those who may not edit it: the same collapsible item lines, no edits. */
export function EnquiriesReadTable({ props, belowStats }: { props: ServerDataTableProps; belowStats?: ReactNode }) {
  return <ServerDataTable {...props} belowStats={belowStats} expand={DOCKET_ITEMS} cells={{ ...DOCKET_CELL, ...docCells }} />;
}

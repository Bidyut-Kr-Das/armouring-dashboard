"use client";

import Link from "next/link";
import { createContext, useContext, useEffect, useState, useSyncExternalStore, useTransition, type ReactNode } from "react";
import { CompareSheet } from "@/app/gtp/_compare";
import type { AutoTable } from "@/app/gtp/_preview";
import { tableUrl } from "@/lib/tables/client";
import { Button } from "@/components/ui/button";
import { DownloadButton } from "@/components/ui/download";
import { Input } from "@/components/ui/field";
import { ServerDataTable, type ServerDataTableProps } from "@/components/table/server-data-table";
import type { Row } from "@/lib/tables/shared";
import { deskLinks } from "@/lib/flow/types";
import { checkMailNowAction, createFromMailAction, ignoreMailAction, linkMailAction, type MailActionResponse } from "./actions";
import { editEnquiry } from "./docket/actions";
import { runDraftCosting } from "../quotation/costing/[docket]/actions";

/** What the Compare window of a GTP cell needs from the server: its table, and whether the reader may run a comparison. */
type GtpCompareProps = { table: AutoTable; mayWrite: boolean };
const GtpCompareContext = createContext<GtpCompareProps | null>(null);

const link = "font-medium text-accent-ink hover:underline";
const str = (v: Row[string] | undefined) => (v === null || v === undefined ? "" : String(v));
const DocketLink = ({ docket }: { docket: string }) => (docket ? <Link href={deskLinks.enquiry(docket)} className={link}>{docket}</Link> : <>–</>);

/**
 * The enquiry list with laser-tender's edits in its rows (app/page.tsx:1652-1960): Allocated To from the assignee names – permanent
 * once set, and the same party's other unallocated dockets follow – Status, Email, Subject and Contact as text, Reverse Auction and
 * Lost / Still Scope as choices ("Awarded" comes from the contract, so it is not a choice). `clear` = the choice that empties a cell.
 * `mayCost`: a new costing is made from the Auto costing column (user, 16-Dec-26; laser-tender app/page.tsx:2034-2046, the admin only there).
 */
export function EnquiriesTable({ props, assignees, clear, mayCost, belowStats, compare }: { compare: GtpCompareProps; props: ServerDataTableProps; assignees: string[]; clear: string; mayCost: boolean; belowStats?: ReactNode }) {
  return (
    <GtpCompareContext value={compare}>
    <ServerDataTable
      {...props}
      belowStats={belowStats}
      expand={DOCKET_ITEMS}
      cells={{ ...DOCKET_CELL, ...costingCell(mayCost), ...docCells }}
      edit={{
        key: "docketNumber",
        options: { allocatedTo: assignees },
        locked: (r, c) => (c === "allocatedTo" ? !!str(r.allocatedTo).trim() : c === "tenderPurchase" ? r.createdIn !== "App" && !["auto", "manual"].includes(str(r.typeSource)) && !!str(r.tenderPurchase).trim() : c === "lostStillScope" && r.lostStillScope === "Awarded"),
        refresh: ["allocatedTo", "reverseAuction", "lostStillScope", "tenderPurchase", "status"],
        save: async (docket, field, value) => {
          const r = await editEnquiry(docket, field, value === clear || value === "" ? null : value);
          return r.success ? null : (r.error ?? "Could not save the change.");
        },
      }}
    />
    </GtpCompareContext>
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
type DocLine = { id: string; gtpRecordId?: string | null; docket?: string; gtpRequired: string; csdRequired: string; ddRequired: string; gtpStatus: string | null; gtpNote: string | null; csdStatus: string | null; csdDocId?: string | null; preGtp?: string | null; preGtpNote?: string | null; preGtpFileId?: string | null; ddStatus: string | null; ddDocId?: string | null; sunilDocket: string | null; sunilFile: string | null; sunilFileId: string | null;
  saved?: { CSD?: SavedDrawing; DD?: SavedDrawing }; gtpDiff: string | null; csdFile: string | null; csdFileId: string | null; ddFile: string | null; ddFileId: string | null };
const DOC_TONE: Record<string, string> = { GENERATED: "bg-good-soft text-good", GENERATING: "bg-accent-soft text-accent-ink", FAILED: "bg-critical-soft text-critical", "NOT BUILT": "bg-warning-soft text-warning" };
const DOCS = [["GTP", "gtpRequired", "gtpStatus", "GTP"], ["CSD", "csdRequired", "csdStatus", "CSD"], ["DD", "ddRequired", "ddStatus", "Drum drawing"]] as const;

type DocPart = "auto" | "dims" | "plain" | "real" | "compare";
/** A saved drawing that fits the line (lib/tender/drawing-library.ts): `exact` = its dimensions match too. */
type SavedDrawing = { id: string; exact: boolean; docket: string; withUrl: string | null; withoutUrl: string | null };
const docLink = "text-accent-ink hover:underline";
const Open = ({ href, children }: { href: string; children: ReactNode }) => <a href={href} target="_blank" rel="noopener noreferrer" className={docLink}>{children}</a>;

// The document just made, shown at once in every column of its group without waiting for the list to reload (Puja, 16-Dec-26: "no link found").
type Made = { id: string; status: string };
const madeDocs = new Map<string, Made>();
const madeListeners = new Set<() => void>();
const onMade = (f: () => void) => (madeListeners.add(f), () => void madeListeners.delete(f));
const setMade = (key: string, m: Made) => { madeDocs.set(key, m); madeListeners.forEach((f) => f()); };
/** One line's GTP, CSD or drum drawing, in three columns (user, 16-Dec-26): the AI document, the real one, the comparison. A button only where the document is required; the click makes it (Puja, 15-Dec-26). */
function DocCell({ d, kind, part }: { d: DocLine | undefined; kind: (typeof DOCS)[number]; part: DocPart }) {
  const [busy, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const madeKey = `${d?.id}:${kind[0]}`;
  const made = useSyncExternalStore(onMade, () => madeDocs.get(madeKey), () => undefined);
  const compare = useContext(GtpCompareContext);
  const [k, req, st, label] = kind;
  if (!d) return null;
  // a real document is linked whether or not one is required on the line (Puja, 16-Dec-26)
  const hasReal = k === "GTP" ? d.sunilFileId : k === "CSD" ? d.csdFileId : d.ddFileId;
  if (d[req] !== "Required" && !(part === "real" && hasReal)) return part === "auto" ? <span className="text-ink-2">Not required</span> : null;
  const make = (inputs?: Record<string, string>) => start(async () => {
    const r = await fetch("/api/enquiry/item-doc", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ itemId: d.id, kind: k, inputs }) });
    const j = (await r.json().catch(() => ({}))) as { note?: string; error?: string; documentId?: string; status?: string };
    setMsg(j.error ?? j.note ?? null);
    if (j.documentId && j.status) setMade(madeKey, { id: j.documentId, status: j.status });
  });
  // AI document (made only on a click), the existing document, and the differences (Puja, 15-Dec-26)
  const existing = k === "GTP" ? (d.sunilFileId ? { href: `/api/gtp/real?id=${encodeURIComponent(d.sunilFileId)}`, name: d.sunilFile ?? "Sunilji's GTP" } : null)
    : k === "CSD" ? (d.csdFileId ? { href: `/api/enquiry/attachment?id=${d.csdFileId}`, name: d.csdFile ?? "CSD" } : null)
    : d.ddFileId ? { href: `/api/enquiry/attachment?id=${d.ddFileId}`, name: d.ddFile ?? "Drum drawing" } : null;
  // no existing GTP: the same utility's pre-approved GTP stands in for the comparison (Puja, 16-Dec-26)
  const pre = k === "GTP" && !existing && d.preGtp ? { href: d.preGtp, name: d.preGtpNote ?? "Pre-approved GTP" } : null;
  const diff = k === "GTP"
    ? d.gtpDiff ?? (d[st] !== "GENERATED" ? "Generate the AI GTP to compare" : pre ? "Not compared yet with the pre-approved GTP of this utility" : !existing ? (d.preGtpNote ?? "No existing or pre-approved GTP of this utility to compare with") : "Not compared yet")
    : k === "CSD" ? (!existing ? "No real CSD to compare with" : d[st] === "GENERATED" ? "Both available: open them side by side" : "Generate the AI CSD to compare")
    : !existing ? `No real ${label.toLowerCase()} to compare with` : d[st] === "GENERATED" ? "Both available: open them side by side" : `Generate the AI ${label.toLowerCase()} to compare`;
  const realFile = existing ? { id: d.sunilFileId!, name: existing.name } : pre && d.preGtpFileId ? { id: d.preGtpFileId, name: pre.name } : null;
  const view = `/api/enquiry/gtp-view?record=${encodeURIComponent(d.gtpRecordId ?? "")}`;
  // The CSD or drum drawing to show: the line's own, else the saved one that fits it (user, 16-Dec-26).
  const status = made?.status ?? d[st];
  const ownId = status === "GENERATED" ? made?.id ?? (k === "CSD" ? d.csdDocId : d.ddDocId) : null;
  const saved = k === "GTP" ? undefined : d.saved?.[k];
  const drawing = (format: "" | "&format=pictorial") => {
    const plain = format !== "", src = ownId ? `doc=${ownId}` : saved && (saved.exact || plain) ? `saved=${saved.id}` : null;
    if (!src) return null;
    const drive = saved && (saved.exact || (plain && !ownId)) ? (plain ? saved.withoutUrl : saved.withUrl) : null;
    const href = `/api/enquiry/csd?${src}${format}`;
    return (
      <div className="grid justify-items-start gap-1.5 text-label">
        {!ownId && <span className="text-ink-2">Saved from {saved!.docket}</span>}
        <Open href={href}>Open</Open>
        <DownloadButton link href={`${href}&pdf=1`} name={k === "CSD" ? "CSD.pdf" : "Drum drawing.pdf"}>Download PDF</DownloadButton>
        {drive && <Open href={drive}>Open in Drive</Open>}
      </div>
    );
  };
  if (part === "dims") return drawing("") ?? <span className="text-ink-2">{saved ? "The saved CSD has other dimensions" : "No saved CSD of this item or specification"}</span>;
  if (part === "plain") return drawing("&format=pictorial") ?? <span className="text-ink-2">No saved CSD of this item or specification</span>;
  if (part === "real") {
    const real = existing ?? pre;
    return real ? <a href={real.href} target="_blank" rel="noopener noreferrer" className="text-accent-ink hover:underline">{real.name}</a>
      : <span className="text-ink-2">{k === "GTP" && d.preGtpNote ? d.preGtpNote : "None found"}</span>;
  }
  if (part === "compare")
    return (
      <div className="grid justify-items-start gap-1.5 text-label">
        {k === "GTP" && d.gtpStatus === "GENERATED" && d.gtpRecordId && compare && realFile &&
          <CompareSheet recordId={d.gtpRecordId} docket={d.docket ?? ""} files={[realFile]} mayWrite={compare.mayWrite} table={compare.table} />}
        <span className="whitespace-pre-line wrap-break-word">{diff}</span>
      </div>
    );
  return (
    <div className="grid justify-items-start gap-1.5 text-label">
      <div className="flex flex-wrap items-center gap-1.5">
        {(made?.status ?? d[st]) && <span className={`rounded-full px-2 py-0.5 ${DOC_TONE[(made?.status ?? d[st])!] ?? "bg-(--row-hover-bg) text-ink-2"}`}>{made?.status ?? d[st]}</span>}
        <Button variant="secondary" loading={busy} disabled={status === "GENERATING"} onClick={() => make()}>{status && status !== "NOT BUILT" ? "Generate again" : "Generate"}</Button>
      </div>
      {k === "CSD" && !ownId && saved && <span>{saved.exact ? "A saved CSD is selected: same item or specification, same dimensions." : "A saved CSD without dimensions is selected: the dimensions do not match."}</span>}
      {k === "DD" && drawing("")}
      {k === "GTP" && d.gtpStatus === "GENERATED" && d.gtpRecordId && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <a href={view} target="_blank" rel="noopener noreferrer" className="text-accent-ink hover:underline">View AI GTP</a>
          <a href={`${view}&format=pdf`} className="text-accent-ink hover:underline">Download PDF</a>
        </div>
      )}
      {k === "GTP" && d.gtpStatus === "GENERATED" && <FinalGtpMail d={d} />}
      {k === "CSD" && <CsdFields itemId={d.id} busy={busy} onDraw={(inputs) => make(inputs)} />}
      {msg && <span className="text-ink-2">{msg}</span>}
    </div>
  );
}

/** The list's column of each document's part (lib/tables/defs-tender.ts tq-enquiries). */
const DOC_KEYS: Record<(typeof DOCS)[number][0], { auto: string; real: string; compare: string; dims?: string; plain?: string }> = {
  GTP: { auto: "lineGtp", real: "realGtp", compare: "compareGtp" },
  CSD: { auto: "lineCsd", dims: "csdDims", plain: "csdPlain", real: "realCsd", compare: "compareCsd" },
  DD: { auto: "lineDd", real: "realDd", compare: "compareDd" },
};

type CsdField = { value: string; source: string; ref?: string };
const CSD_LABELS: [string, string][] = [["cores", "No. of cores"], ["size", "Conductor size (sq mm)"], ["conductor", "Conductor material"], ["conductorDia", "Conductor diameter (mm)"],
  ["condScreen", "Conductor screen (mm)"], ["insulation", "Insulation material"], ["insThk", "Insulation thickness (mm)"], ["insScreen", "Insulation screen (mm)"],
  ["metalScreen", "Metallic screen"], ["innerThk", "Inner sheath (mm)"], ["armour", "Armour"], ["outerThk", "Outer sheath (mm)"], ["outerMaterial", "Outer sheath material"],
  ["kv", "Voltage grade"], ["standard", "Standard"]];
/**
 * The CSD's fields (Puja, 15-Dec-26): filled from the ERP name, the IS table (HT XLPE) or a calculation, each with its source; a person
 * types what the tender / GTP gives, and Draw makes the drawing from them. Blank thicknesses are not guessed.
 */
function CsdFields({ itemId, busy, onDraw }: { itemId: string; busy: boolean; onDraw: (inputs: Record<string, string>) => void }) {
  const [open, setOpen] = useState(false);
  const [spec, setSpec] = useState<Record<string, CsdField> | null>(null);
  const [typed, setTyped] = useState<Record<string, string>>({});
  const load = () => { setOpen((o) => !o); if (!spec) fetch(`/api/enquiry/csd?item=${itemId}`).then((r) => r.json()).then((j) => setSpec(j)).catch(() => setSpec({})); };
  return (
    <div className="grid gap-1">
      <button type="button" className="text-left text-accent-ink hover:underline" onClick={load}>{open ? "Hide CSD fields" : "CSD fields"}</button>
      {open && spec && (
        <div className="grid gap-1">
          {CSD_LABELS.map(([k, label]) => (
            <label key={k} className="grid grid-cols-[9rem_1fr] items-center gap-1">
              <span className="text-ink-2">{label}</span>
              <input defaultValue={spec[k]?.source === "ENTERED" ? spec[k].value : ""} placeholder={spec[k]?.value ? `${spec[k].value} (${spec[k].source})` : "to be filled"}
                onChange={(e) => setTyped((t) => ({ ...t, [k]: e.target.value }))} className="h-7 rounded-sm border bg-surface px-1.5 text-label" />
            </label>
          ))}
          <Button variant="secondary" loading={busy} onClick={() => onDraw({ ...Object.fromEntries(Object.entries(spec).filter(([, f]) => f.source === "ENTERED").map(([k, f]) => [k, f.value])), ...typed })}>Draw CSD</Button>
        </div>
      )}
    </div>
  );
}

type GtpMailDraft = { docket: string; to: string[]; cc: string[]; subject: string; body: string; attachmentName: string; note: string };
/**
 * The final GTP mail as the technical team sends it (Puja, 15-Dec-26): one PDF attachment named "GTP and CSD - <docket> - <items>.pdf",
 * a short body, the standard CC list, and the reviewer's instructions to modify. Drafted and editable here; Send stays off until the
 * sending mailbox is connected.
 */
function FinalGtpMail({ d }: { d: DocLine }) {
  const [open, setOpen] = useState(false);
  const [notes, setNotes] = useState("");
  const [mail, setMail] = useState<GtpMailDraft | null>(null);
  const [busy, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const docket = d.docket ?? "";
  const load = () => start(async () => {
    setErr(null);
    const r = await fetch(`/api/enquiry/gtp-mail?docket=${encodeURIComponent(docket)}&instructions=${encodeURIComponent(notes)}`);
    const j = await r.json().catch(() => ({}));
    if (!r.ok) setErr(j.error ?? "Could not draft the mail"); else setMail(j);
  });
  const pdf = () => start(async () => {
    setErr(null);
    const r = await fetch("/api/gtp/generate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ recordId: d.gtpRecordId, format: "pdf", source: "auto" }) });
    if (!r.ok) { setErr((await r.json().catch(() => ({}))).error ?? "Could not make the PDF"); return; }
    const url = URL.createObjectURL(await r.blob());
    const a = document.createElement("a");
    a.href = url; a.download = mail?.attachmentName ?? "GTP.pdf"; a.click();
    URL.revokeObjectURL(url);
  });
  if (!open) return <Button variant="quiet" onClick={() => { setOpen(true); load(); }}>Final GTP mail</Button>;
  const field = "w-full rounded-sm border bg-surface px-2 py-1";
  return (
    <div className="grid w-full max-w-xl gap-1.5 rounded-sm border p-2">
      <label className="grid gap-0.5"><span className="font-medium text-ink-2">Instructions to modify (go in the mail)</span>
        <textarea className={field} rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} onBlur={load} /></label>
      {mail && (
        <>
          <label className="grid gap-0.5"><span className="font-medium text-ink-2">To</span>
            <input className={field} value={mail.to.join(", ")} onChange={(e) => setMail({ ...mail, to: e.target.value.split(/\s*,\s*/) })} /></label>
          <label className="grid gap-0.5"><span className="font-medium text-ink-2">CC</span>
            <input className={field} value={mail.cc.join(", ")} onChange={(e) => setMail({ ...mail, cc: e.target.value.split(/\s*,\s*/) })} /></label>
          <label className="grid gap-0.5"><span className="font-medium text-ink-2">Subject</span>
            <input className={field} value={mail.subject} onChange={(e) => setMail({ ...mail, subject: e.target.value })} /></label>
          <label className="grid gap-0.5"><span className="font-medium text-ink-2">Mail</span>
            <textarea className={field} rows={6} value={mail.body} onChange={(e) => setMail({ ...mail, body: e.target.value })} /></label>
          <span className="text-ink-2">Attachment: {mail.attachmentName}. {mail.note}</span>
        </>
      )}
      <div className="flex flex-wrap gap-1.5">
        <Button variant="secondary" loading={busy} disabled={!d.gtpRecordId} onClick={pdf}>Download PDF</Button>
        <Button variant="secondary" disabled={!mail} onClick={() => mail && navigator.clipboard.writeText(`To: ${mail.to.join(", ")}\nCC: ${mail.cc.join(", ")}\nSubject: ${mail.subject}\n\n${mail.body}`)}>Copy mail</Button>
        <Button disabled title="Sending waits for the sending mailbox to be connected">Send</Button>
        <Button variant="quiet" onClick={() => setOpen(false)}>Close</Button>
      </div>
      {err && <span className="text-critical">{err}</span>}
    </div>
  );
}

type PvLine = { id: string; offerBasis: string | null; basisFrom: string | null; pvFormula: string | null; baseDate: string | null; baseDateSource: string | null; pvTerms: string | null; pvIndexRule: string | null; pvCeiling: number | null; baseDateCheck: string | null };
type DocketMail = { threadId: string; mailDate: string | null; status: string | null; from: string | null; subject: string | null; files: string | null };
/** Rows of one table for one docket (its docket column), page 1 of 100: the dropdown's extra parts, empty on failure. */
const docketRows = <T,>(table: string, column: string, docket: string, signal: AbortSignal): Promise<T[]> =>
  fetch(tableUrl(table, { machine: "FLOW", key: "", page: 1, size: 100, sort: null, dir: "asc", filters: { [column]: [docket] }, text: {}, range: {} }), { signal })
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

/** The docket's own part, nested under it (Puja, 15-Dec-26): why it is not costed, every attachment (Smartsheet ones annexed). Not what a column already shows: offer basis, RM rates, CVA (user, 16-Dec-26). */
function DocketPart({ r, files, history }: { r: Row; files: DocketFile[]; history: StatusEntry[] }) {
  const att = str(r.attachment);
  return (
    <div className="grid gap-1 rounded-sm bg-surface px-2 py-1.5 text-label">
      {str(r.notCostedWhy) && <span className="text-warning">Not costed yet: {str(r.notCostedWhy)}</span>}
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
function DocketPanel({ r }: { r: Row }) {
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
      <DocketPart r={r} files={files} history={history} />
      <DocketPv rows={pv} />
      <DocketMails mails={mails} />
    </div>
  );
}

/** An opened docket's item lines as rows in the list's own columns (Puja, 15-Dec-26): each line with its own fields. */
async function loadLines(r: Row): Promise<Row[]> {
  const docket = str(r.docketNumber);
  const ac = new AbortController();
  const [saved, lines, pv, docs, files] = await Promise.all([
    fetch(`/api/enquiry/item-doc?docket=${encodeURIComponent(docket)}`).then((x) => (x.ok ? x.json() : {})).catch(() => ({})) as Promise<Record<string, DocLine["saved"]>>,
    docketRows<ItemLine>("tq-item-compare", "docket", docket, ac.signal),
    docketRows<PvLine>("tq-pv-terms", "docket", docket, ac.signal),
    docketRows<DocLine>("tq-item-docs", "docket", docket, ac.signal),
    docketRows<DocketFile>("tq-docket-attachments", "docket", docket, ac.signal),
  ]);
  const pvBy = new Map(pv.map((x) => [String(x.id), x]));
  const docBy = new Map(docs.map((x) => [String(x.id), { ...x, saved: saved[String(x.id)] }]));
  for (const x of docs) for (const [k] of DOCS) madeDocs.delete(`${x.id}:${k}`); // these rows are read fresh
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
      // the phone cards show a field only when it has a value; the cells draw the rest from __doc
      ...Object.fromEntries(DOCS.flatMap(([k, req]) => (d?.[req] === "Required" ? Object.values(DOC_KEYS[k]).slice(1).map((key) => [key, "shown"]) : []))),
    } as Row;
  });
}

/** The docket row's real documents: each file as a link (Puja, 16-Dec-26: "only available dikha rha h, link kyun ni h"). */
const REAL_FILES: Record<string, [string, (id: string) => string]> = {
  realGtp: ["realGtpFiles", (id) => `/api/gtp/real?id=${encodeURIComponent(id)}`],
  realCsd: ["realCsdFiles", (id) => `/api/enquiry/attachment?id=${encodeURIComponent(id)}`],
  realDd: ["realDdFiles", (id) => `/api/enquiry/attachment?id=${encodeURIComponent(id)}`],
};
function RealFiles({ r, column }: { r: Row; column: string }) {
  const [key, href] = REAL_FILES[column];
  const files = r[key] ? (JSON.parse(str(r[key])) as { id: string; name: string }[]) : [];
  if (!files.length) return <span>{str(r[column]) || "–"}</span>;
  return (
    <div className="grid max-h-24 justify-items-start gap-1 overflow-y-auto">
      {files.map((f) => (
        <a key={f.id} href={href(f.id)} target="_blank" rel="noopener noreferrer" title={f.name} onClick={(e) => e.stopPropagation()} className={`${link} wrap-break-word`}>{f.name}</a>
      ))}
    </div>
  );
}

/** The GTP / CSD / drum drawing cells of a line row, by part; the docket row shows its own words, and links to its real files. */
const docCells: Record<string, (r: Row) => ReactNode> = Object.fromEntries(DOCS.flatMap((kind) => (Object.entries(DOC_KEYS[kind[0]]) as [DocPart, string][]).map(([part, key]) => [
  key,
  (r: Row) => (r.__child ? <DocCell d={r.__doc as unknown as DocLine | undefined} kind={kind} part={part} /> : part === "real" ? <RealFiles r={r} column={key} /> : <span>{str(r[key]) || "–"}</span>),
])));

/** The AI costing sheet, opened in Google Sheets only: no PDF, no download (Puja, 16-Dec-26). */
function AutoCosting({ r, mayCost }: { r: Row; mayCost: boolean }) {
  const docket = str(r.docketNumber), key = `${docket}:costing`;
  const made = useSyncExternalStore(onMade, () => madeDocs.get(key), () => undefined);
  const [busy, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const href = made ? `/api/costing-run/${made.id}/sheet` : str(r.aiCosting);
  const run = () => start(async () => {
    setError(null);
    const res = await runDraftCosting(docket).catch(() => ({ success: false as const, error: "Could not reach the server. Try again.", runId: undefined, revision: undefined }));
    if (res.success && res.runId) setMade(key, { id: res.runId, status: `Rev ${res.revision} made now` });
    else setError(res.error ?? "The costing was not made.");
  });
  return (
    <div className="grid justify-items-start gap-1.5 text-label">
      {href ? <a href={href} target="_blank" rel="noopener noreferrer" className={link}>Open</a> : !mayCost && <>–</>}
      {made && <span className="text-ink-2">{made.status}</span>}
      {mayCost && <Button variant="secondary" loading={busy} onClick={run}>{href ? "Generate again" : "Generate"}<span className="sr-only"> the costing of {docket}</span></Button>}
      {error && <span role="alert" className="text-warning">{error}</span>}
    </div>
  );
}
const costingCell = (mayCost: boolean) => ({ aiCosting: (r: Row) => (r.__child ? null : <AutoCosting r={r} mayCost={mayCost} />) });

/** Docket number with its parallel docket under it, in one column (Puja, 15-Dec-26). */
const DOCKET_CELL = {
  docketNumber: (r: Row) => r.__child ? null : (
    <div className="grid gap-0.5">
      <span>{str(r.docketNumber)}</span>
      {str(r.parallelDocket) && <span className="text-label text-ink-2">{r.createdIn === "App" ? "Smartsheet" : "App"}: {str(r.parallelDocket)}</span>}
    </div>
  ),
};

const DOCKET_ITEMS = { label: "item lines and docket details", children: loadLines, render: (r: Row) => <DocketPanel r={r} /> };

/** The enquiry list for those who may not edit it: the same collapsible item lines, no edits. */
export function EnquiriesReadTable({ props, belowStats, compare }: { compare: GtpCompareProps; props: ServerDataTableProps; belowStats?: ReactNode }) {
  return <GtpCompareContext value={compare}><ServerDataTable {...props} belowStats={belowStats} expand={DOCKET_ITEMS} cells={{ ...DOCKET_CELL, ...costingCell(false), ...docCells }} /></GtpCompareContext>;
}

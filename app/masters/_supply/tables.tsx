"use client";

import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Download, ExternalLink, Eye, FileText, FolderOpen, Mail, ScanSearch, RefreshCw, Scissors, Sparkles, Upload, X } from "lucide-react";
import { ServerDataTable, type ServerDataTableProps } from "@/components/table/server-data-table";
import { Button, IconButton } from "@/components/table/ui";
import { Button as FormButton } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import type { Row } from "@/lib/tables/shared";
import {
  createPerformanceCertificate,
  createPerformanceCertificateUpload,
  publishPerformanceCertificateJobs,
  splitPerformanceCertificatePages,
} from "@/lib/tenderexec/actions/performanceCertificates";
import { mailSupplyCertificate, makeSupplyCertificate, savePerformance, saveSupply, scanSupplyDocuments, supplyBillFiles, syncSupplyQuotations, type BillFile } from "./actions";

const str = (v: Row[string] | undefined) => (v === null || v === undefined ? "" : String(v));
const LINK = "inline-flex items-center gap-1 text-xs font-medium text-accent-ink hover:underline";

/** A one-line result under the page's buttons; status in words. */
function Note({ text, tone }: { text: string; tone: "good" | "bad" }) {
  return <p role="status" className={tone === "bad" ? "text-xs text-critical" : "text-xs text-ink-2"}>{text}</p>;
}

function download(base64: string, fileName: string) {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: fileName });
  a.click();
  URL.revokeObjectURL(url);
}

const formatSize = (bytes: number) => {
  if (!bytes) return "0 bytes";
  const i = Math.min(3, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${parseFloat((bytes / 1024 ** i).toFixed(1))} ${["bytes", "KB", "MB", "GB"][i]}`;
};

/** The sale bill's scanned documents, then its online links (the source's DocumentList). */
function FilesSheet({ bill, links, onClose }: { bill: string; links: string[]; onClose: () => void }) {
  const [files, setFiles] = useState<BillFile[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    supplyBillFiles(bill).then((r) => ("error" in r ? setError(r.error) : setFiles(r.files)));
  }, [bill]);
  const base = `/api/tender-desk/supply-history/${encodeURIComponent(bill)}/files`;
  return (
    <Sheet open onClose={onClose} title={`Documents for sale bill ${bill}`} width="40rem">
      {error ? (
        <p className="text-critical">{error}</p>
      ) : !files ? (
        <p className="text-ink-2">Loading the documents…</p>
      ) : files.length + links.length === 0 ? (
        <p className="text-ink-2">No documents found for this sale bill.</p>
      ) : (
        <ul className="divide-y divide-line">
          {files.map((f) => (
            <li key={f.fileId} className="flex items-center gap-2 py-2">
              <FileText className="size-4 shrink-0 text-ink-3" aria-hidden />
              <div className="min-w-0 flex-1">
                <div className="truncate" title={f.filename}>{f.filename}</div>
                <div className="num text-xs text-ink-3">{formatSize(f.size)} · {new Date(f.lastModified).toLocaleDateString("en-IN")}</div>
              </div>
              {f.extension.toLowerCase() === ".pdf" && (
                <a className={LINK} href={`${base}/${encodeURIComponent(f.fileId)}`} target="_blank" rel="noopener noreferrer"><Eye className="size-3.5" aria-hidden /> View</a>
              )}
              <a className={LINK} href={`${base}/${encodeURIComponent(f.fileId)}?download=1`}><Download className="size-3.5" aria-hidden /> Download</a>
            </li>
          ))}
          {links.map((url) => (
            <li key={url} className="flex items-center gap-2 py-2">
              <FileText className="size-4 shrink-0 text-ink-3" aria-hidden />
              <span className="min-w-0 flex-1 truncate" title={url}>Online document</span>
              <a className={LINK} href={url} target="_blank" rel="noopener noreferrer"><ExternalLink className="size-3.5" aria-hidden /> Open</a>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  );
}

/** Generate the party ref's certificate (PDF, also saved to Drive), open it, mail it (the source's CertificateCell). */
function CertificateCell({ row, mayWrite }: { row: Row; mayWrite: boolean }) {
  const router = useRouter();
  const ref = str(row.partyRefNo).trim();
  const [busy, setBusy] = useState<"pdf" | "mail" | null>(null);
  const [note, setNote] = useState<{ text: string; tone: "good" | "bad" } | null>(null);
  if (!ref) return <span className="text-ink-3">No party ref</span>;
  const url = str(row.certificateUrl);
  const make = async () => {
    setBusy("pdf");
    const r = await makeSupplyCertificate(ref).catch(() => ({ error: "Could not generate. Try again." }));
    setBusy(null);
    if ("error" in r) return setNote({ text: r.error, tone: "bad" });
    download(r.pdf, r.fileName);
    setNote(null);
    router.refresh();
  };
  const mail = async () => {
    setBusy("mail");
    const r = await mailSupplyCertificate(ref).catch(() => ({ error: "Could not send. Try again." }));
    setBusy(null);
    setNote("error" in r ? { text: r.error, tone: "bad" } : { text: `Sent to ${r.to}${r.cc.length ? ` + ${r.cc.length} cc` : ""}`, tone: "good" });
    if (!("error" in r)) router.refresh();
  };
  return (
    <div className="grid gap-1">
      <div className="flex items-center gap-1.5">
        {mayWrite && (
          <Button size="sm" icon={busy === "pdf" ? <RefreshCw className="size-3.5 animate-spin" aria-hidden /> : <FileText className="size-3.5" aria-hidden />} disabled={!!busy} onClick={make}
            title={url ? "Make the certificate again (a new version)" : undefined}>
            {url ? "PDF" : "Generate PDF"}
          </Button>
        )}
        {url && <a className={LINK} href={url} target="_blank" rel="noopener noreferrer"><ExternalLink className="size-3.5" aria-hidden /> Open</a>}
        {mayWrite && url && (
          <Button size="sm" variant="primary" icon={<Mail className="size-3.5" aria-hidden />} disabled={!!busy} onClick={mail}>
            {busy === "mail" ? "Sending…" : "Send email"}
          </Button>
        )}
      </div>
      {note && <Note {...note} />}
    </div>
  );
}

/** A header button that runs one action and says what happened. */
function RunButton({ icon, label, busyLabel, run }: { icon: ReactNode; label: string; busyLabel: string; run: () => Promise<string> }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [note, setNote] = useState<string | null>(null);
  return (
    <span className="inline-flex items-center gap-2">
      <Button icon={icon} disabled={pending} onClick={() => start(async () => { setNote(await run().catch(() => "Something went wrong. Try again.")); router.refresh(); })}>
        {pending ? busyLabel : label}
      </Button>
      {note && <span role="status" className="text-xs text-ink-2">{note}</span>}
    </span>
  );
}

/**
 * Masters > Supply history with the tender executive dashboard's edits: item schedule, email and contact no in the rows, each bill's
 * scanned documents, and the certificate of satisfactory performance per party ref (generate, open, email).
 */
export function SupplyTable({ props, mayWrite }: { props: ServerDataTableProps; mayWrite: boolean }) {
  const [files, setFiles] = useState<{ bill: string; links: string[] } | null>(null);
  return (
    <>
      <ServerDataTable
        {...props}
        edit={mayWrite ? { key: "id", save: saveSupply, refresh: ["email"] } : undefined}
        belowStats={
          mayWrite ? (
            <div className="flex flex-wrap items-center gap-2">
              <RunButton icon={<RefreshCw className="size-3.5" aria-hidden />} label="Sync quotation no" busyLabel="Syncing…" run={syncSupplyQuotations} />
              <RunButton icon={<ScanSearch className="size-3.5" aria-hidden />} label="Scan documents" busyLabel="Scanning…" run={scanSupplyDocuments} />
            </div>
          ) : undefined
        }
        cells={{
          hasDocuments: (r) => {
            const links = str(r.attachmentUrl).split(",").map((u) => u.trim()).filter(Boolean);
            return r.hasDocuments || links.length ? (
              <Button size="sm" icon={<FolderOpen className="size-3.5" aria-hidden />} onClick={() => setFiles({ bill: str(r.saleBillNo), links })}>View files</Button>
            ) : (
              <span className="text-ink-3">None</span>
            );
          },
        }}
        rowActions={{ header: "Certificate", width: 260, cell: (r) => <CertificateCell row={r} mayWrite={mayWrite} /> }}
      />
      {files && <FilesSheet bill={files.bill} links={files.links} onClose={() => setFiles(null)} />}
    </>
  );
}

const ACCEPT = ".pdf,.png,.jpg,.jpeg,.gif,.webp,.bmp,.svg,.doc,.docx,.xls,.xlsx";

/** Each file goes straight to the bucket (presigned PUT), then becomes a new certificate row (the source's UploadCertificateDialog). */
function UploadSheet({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const upload = async () => {
    setBusy(true);
    setError(null);
    try {
      await Promise.all(
        files.map(async (file) => {
          const contentType = file.type || "application/octet-stream";
          const { uploadUrl, publicUrl } = await createPerformanceCertificateUpload(file.name, contentType);
          const res = await fetch(uploadUrl, { method: "PUT", body: file, headers: { "Content-Type": contentType } });
          if (!res.ok) throw new Error(`Upload of ${file.name} failed (${res.status})`);
          await createPerformanceCertificate(file.name, publicUrl);
        }),
      );
      onClose();
    } catch (e) {
      setError((e as Error).message || "Could not upload. Try again.");
    } finally {
      setBusy(false);
      router.refresh();
    }
  };
  return (
    <Sheet open onClose={onClose} title="Upload performance certificates">
      <div className="flex flex-col gap-3">
        <p className="text-ink-2">Each file is stored and added as a new row.</p>
        <input ref={input} type="file" multiple accept={ACCEPT} className="sr-only" onChange={(e) => { const picked = e.target.files; if (picked?.length) setFiles((f) => [...f, ...Array.from(picked)]); e.target.value = ""; }} />
        <FormButton disabled={busy} onClick={() => input.current?.click()}><Upload className="size-4" aria-hidden /> Choose files</FormButton>
        {files.length ? (
          <ul className="divide-y divide-line">
            {files.map((f, i) => (
              <li key={`${f.name}-${f.size}-${i}`} className="flex items-center gap-2 py-1.5">
                <FileText className="size-4 shrink-0 text-ink-3" aria-hidden />
                <span className="min-w-0 flex-1 truncate" title={f.name}>{f.name}</span>
                <IconButton size="sm" label={`Remove ${f.name}`} disabled={busy} onClick={() => setFiles((all) => all.filter((_, j) => j !== i))}><X className="size-3.5" /></IconButton>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-ink-3">No files chosen.</p>
        )}
        {error && <p role="alert" className="text-critical">{error}</p>}
        <div className="flex justify-end gap-2">
          <FormButton variant="quiet" disabled={busy} onClick={onClose}>Cancel</FormButton>
          <FormButton variant="primary" loading={busy} disabled={!files.length} onClick={upload}>{files.length ? `Upload ${files.length}` : "Upload"}</FormButton>
        </div>
      </div>
    </Sheet>
  );
}

const isPdf = (url: string) => {
  try {
    return new URL(url).pathname.toLowerCase().endsWith(".pdf");
  } catch {
    return false;
  }
};

function SplitButton({ id }: { id: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [note, setNote] = useState<{ text: string; tone: "good" | "bad" } | null>(null);
  return (
    <div className="grid gap-1">
      <Button size="sm" icon={<Scissors className="size-3.5" aria-hidden />} disabled={pending}
        onClick={() => start(async () => {
          try {
            const { pages } = await splitPerformanceCertificatePages(id);
            setNote({ text: `Split into ${pages} page rows`, tone: "good" });
            router.refresh();
          } catch (e) {
            setNote({ text: (e as Error).message || "Could not split it.", tone: "bad" });
          }
        })}>
        {pending ? "Splitting…" : "Split pages"}
      </Button>
      {note && <Note {...note} />}
    </div>
  );
}

/**
 * Masters > Performance history with the tender executive dashboard's edits: party, utility, received from, item schedule,
 * issue and signing dates, duplicate of (and use / not use for admins) in the rows; upload, split a PDF into page rows, and
 * Analyze certificates (one job per file name to the performance-certificate worker, RabbitMQ agent:performance_cert).
 */
export function PerformanceTable({ props, mayWrite, options }: { props: ServerDataTableProps; mayWrite: boolean; options: Record<string, readonly string[]> }) {
  const [uploading, setUploading] = useState(false);
  return (
    <>
      <ServerDataTable
        {...props}
        edit={mayWrite ? { key: "id", save: savePerformance, options, refresh: ["duplicateOf"] } : undefined}
        belowStats={
          mayWrite ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="primary" icon={<Upload className="size-3.5" aria-hidden />} onClick={() => setUploading(true)}>Upload certificates</Button>
              <RunButton icon={<Sparkles className="size-3.5" aria-hidden />} label="Analyze certificates" busyLabel="Starting…"
                run={async () => { const { jobs, files } = await publishPerformanceCertificateJobs(); return `Analysis started: ${jobs} jobs, ${files} files.`; }} />
            </div>
          ) : undefined
        }
        rowActions={mayWrite ? { header: "Split", width: 150, cell: (r) => (isPdf(str(r.certificateUrl)) ? <SplitButton id={str(r.id)} /> : <span className="text-ink-3">Not a PDF</span>) } : undefined}
      />
      {uploading && <UploadSheet onClose={() => setUploading(false)} />}
    </>
  );
}

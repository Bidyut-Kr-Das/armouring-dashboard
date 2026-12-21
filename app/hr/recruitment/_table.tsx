"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Download, Eye, FileText, FileUp, Mail, MessageCircle, Paperclip, Pencil } from "lucide-react";
import { ServerDataTable, type ServerDataTableProps } from "@/components/table/server-data-table";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { showExperience } from "@/lib/hr/normalize";
import type { Row } from "@/lib/tables/shared";
import { candidateThread, saveCandidate, type ThreadMessage } from "./actions";

type File = { name: string; view: string; down: string };

/** The Attachments cell's lines ("name<TAB>view<TAB>download", lib/tables/defs-hr.ts) as files. */
const filesOf = (row: Row): File[] =>
  String(row.attachments ?? "")
    .split("\n")
    .filter(Boolean)
    .map((l) => {
      const [name, view, down] = l.split("\t");
      return { name, view, down };
    });

/** A link the upload just answered ("<drive link>#<name>") as a file, as the cell will show it after a reload. */
const uploaded = (link: string): File => {
  const [url, name] = [link.slice(0, link.indexOf("#")), link.slice(link.indexOf("#") + 1)];
  const id = url.match(/[?&]id=([\w-]+)/)?.[1];
  return { name, view: url, down: id ? `https://drive.google.com/uc?export=download&id=${id}` : url };
};

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const link = "press inline-flex items-center gap-1 whitespace-nowrap text-xs font-medium text-accent-ink hover:underline";

function Files({ files }: { files: File[] }) {
  if (!files.length) return <p className="text-label text-ink-3">No files yet.</p>;
  return (
    <ul className="flex flex-col">
      {files.map((f, i) => (
        <li key={`${f.view}:${i}`} className="flex items-center gap-2 border-b border-line py-2 last:border-b-0">
          <FileText className="size-4 shrink-0 text-ink-3" aria-hidden />
          <span className="min-w-0 flex-1 truncate" title={f.name}>
            {f.name}
          </span>
          {f.view && (
            <a href={f.view} target="_blank" rel="noopener noreferrer" className={link} aria-label={`View ${f.name} (new tab)`}>
              <Eye className="size-3.5" aria-hidden />
              View
            </a>
          )}
          {f.down && (
            <a href={f.down} download target="_blank" rel="noopener noreferrer" className={link} aria-label={`Download ${f.name}`}>
              <Download className="size-3.5" aria-hidden />
              Download
            </a>
          )}
        </li>
      ))}
    </ul>
  );
}

/** Drop or choose files: each goes to the HR folder in Drive and onto the candidate (POST /api/hr/candidates/<id>/files). */
function DropZone({ id, onAdded }: { id: string; onAdded: (links: string[]) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const send = async (list: FileList | null) => {
    if (!list?.length) return;
    setBusy(true);
    setError(null);
    const body = new FormData();
    for (const f of list) body.append("files", f);
    try {
      const res = await fetch(`/api/hr/candidates/${id}/files`, { method: "POST", body });
      const data = (await res.json().catch(() => ({}))) as { links?: string[]; error?: string };
      if (!res.ok || !data.links) setError(data.error ?? `Upload failed (${res.status}). Try again.`);
      else onAdded(data.links);
    } catch {
      setError("Network error. Try again.");
    }
    setBusy(false);
  };
  return (
    <div className="space-y-1.5">
      <input ref={input} type="file" multiple className="sr-only" tabIndex={-1} onChange={(e) => { void send(e.target.files); e.target.value = ""; }} />
      <button
        type="button"
        disabled={busy}
        onClick={() => input.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); void send(e.dataTransfer.files); }}
        className={`flex w-full flex-col items-center gap-1.5 rounded-panel border border-dashed px-4 py-6 text-ink-2 enabled:hover:bg-hover ${over ? "border-accent bg-accent-soft text-accent-ink" : "border-line-2"}`}
      >
        <FileUp className="size-5" aria-hidden />
        <span>{busy ? "Uploading to Google Drive..." : "Drop files here, or choose them"}</span>
        <span className="text-caption text-ink-3">Saved in the HR folder in Google Drive, up to 20 MB each</span>
      </button>
      {error && (
        <p role="alert" className="text-label text-bad">
          {error}
        </p>
      )}
    </div>
  );
}

const YEARS = Array.from({ length: 61 }, (_, i) => i);
const MONTHS = Array.from({ length: 12 }, (_, i) => i);
const select = "h-7 rounded-sm border border-line bg-surface px-1.5 text-xs text-ink";

/** Work experience as years and months (user, 21-Dec-26): two dropdowns; a change saves at once. The sheet's own words show when unread. */
function ExperienceCell({ row, mayWrite }: { row: Row; mayWrite: boolean }) {
  const [months, setMonths] = useState<number | null>(row.workExperienceMonths == null ? null : Number(row.workExperienceMonths));
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async (next: number) => {
    const before = months;
    setMonths(next);
    const why = await saveCandidate(String(row.id), "workExperience", String(next)).catch(() => "Could not save. Try again.");
    setError(why);
    if (why) setMonths(before);
  };
  const shown = months == null ? (row.workExperienceText ? <span className="text-ink-3">{String(row.workExperienceText)}</span> : <span className="text-ink-3">–</span>) : <span className="num">{showExperience(months)}</span>;
  if (!mayWrite) return shown;
  if (open)
    return (
      <span className="inline-flex items-center gap-1">
        <select aria-label="Years" className={select} value={Math.floor((months ?? 0) / 12)} onChange={(e) => void save(Number(e.target.value) * 12 + ((months ?? 0) % 12))}>
          {YEARS.map((y) => <option key={y} value={y}>{y} y</option>)}
        </select>
        <select aria-label="Months" className={select} value={(months ?? 0) % 12} onChange={(e) => void save(Math.floor((months ?? 0) / 12) * 12 + Number(e.target.value))}>
          {MONTHS.map((m) => <option key={m} value={m}>{m} m</option>)}
        </select>
        <button type="button" aria-label="Done" onClick={() => setOpen(false)} className="press inline-flex size-6 items-center justify-center rounded-sm text-ink-2 hover:bg-hover">
          <Check className="size-3.5" aria-hidden />
        </button>
      </span>
    );
  return (
    <span className="inline-flex items-center gap-1">
      {shown}
      <button type="button" aria-label="Edit Work experience" onClick={(e) => (e.stopPropagation(), setOpen(true))} className="press inline-flex size-6 items-center justify-center rounded-sm text-ink-3 hover:bg-hover hover:text-ink">
        <Pencil className="size-3.5" aria-hidden />
      </button>
      {error && <span role="alert" className="text-xs text-bad" title={error}>Not saved</span>}
    </span>
  );
}

function Thread({ messages }: { messages: ThreadMessage[] | { error: string } | null }) {
  if (!messages) return <p className="text-label text-ink-3">Loading the conversation...</p>;
  if ("error" in messages) return <p className="text-label text-bad">{messages.error}</p>;
  if (!messages.length) return <p className="text-label text-ink-3">No messages yet. WhatsApp and mail messages with this candidate show here as they arrive.</p>;
  return (
    <ol className="flex flex-col gap-2">
      {messages.map((m) => {
        const out = m.direction === "out";
        const Icon = m.channel === "email" ? Mail : MessageCircle;
        return (
          <li key={m.id} className={`flex flex-col gap-1 ${out ? "items-end" : "items-start"}`}>
            <div className={`max-w-[85%] whitespace-pre-wrap break-words rounded-panel border px-3 py-2 ${out ? "border-accent/30 bg-accent-soft text-ink" : "border-line bg-surface text-ink"}`}>{m.body || <span className="text-ink-3">(no text)</span>}</div>
            <span className="num inline-flex items-center gap-1 text-caption text-ink-3">
              <Icon className="size-3" aria-hidden />
              {m.channel === "email" ? "Mail" : "WhatsApp"}, {out ? "sent" : "received"} {when(m.sentAt)}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** The candidates table; the last column opens a candidate's files and conversation. `options` only for those who may change /hr. */
export function CandidatesTable({ props, options }: { props: ServerDataTableProps; options?: Record<string, readonly string[]> }) {
  const router = useRouter();
  const [row, setRow] = useState<Row | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [messages, setMessages] = useState<ThreadMessage[] | { error: string } | null>(null);
  const openId = useRef<string | null>(null);
  const open = (r: Row) => {
    const id = String(r.id);
    openId.current = id;
    setRow(r);
    setFiles(filesOf(r));
    setMessages(null);
    void candidateThread(id).then((m) => openId.current === id && setMessages(m)); // a later open wins
  };
  const name = row ? String(row.name ?? "") || "Candidate" : "";

  return (
    <>
      <ServerDataTable
        {...props}
        edit={options ? { key: "id", save: saveCandidate, options } : undefined}
        cells={{ workExperience: (r) => <ExperienceCell key={`${String(r.id)}:${String(r.workExperienceMonths)}`} row={r} mayWrite={!!options} /> }}
        rowActions={{
          header: "Files and messages",
          width: 210,
          cell: (r) => (
            <Button className="h-7 whitespace-nowrap px-2 text-xs" onClick={() => open(r)} aria-label={`Open files and messages of ${String(r.name ?? "this candidate")}`}>
              <Paperclip className="size-3.5" aria-hidden />
              {plural(Number(r.files ?? 0), "file")}, {plural(Number(r.messages ?? 0), "message")}
            </Button>
          ),
        }}
      />
      <Sheet open={!!row} onClose={() => { openId.current = null; setRow(null); }} title={name} width="34rem">
        {row && (
          <div className="space-y-6">
            <p className="text-label text-ink-2">{[row.profile, row.currentDesignation, row.currentEmployer].filter(Boolean).join(", ") || "No profile written"}</p>
            <section className="space-y-2" aria-label="Files">
              <h3 className="text-title font-semibold text-ink">Files</h3>
              <Files files={files} />
              {options && (
                <DropZone
                  id={String(row.id)}
                  onAdded={(links) => {
                    setFiles((f) => [...f, ...links.map(uploaded)]);
                    router.refresh();
                  }}
                />
              )}
            </section>
            <section className="space-y-2" aria-label="Conversation">
              <h3 className="text-title font-semibold text-ink">Conversation</h3>
              <Thread messages={messages} />
            </section>
          </div>
        )}
      </Sheet>
    </>
  );
}

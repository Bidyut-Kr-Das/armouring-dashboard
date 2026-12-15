"use client";

import { upload } from "@vercel/blob/client";
import { FileText, Mail, Plus, Sparkles, Trash2, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { SettingsSheet } from "@/components/ui/sheet";
import { ServerDataTable, ToneBadge, type ServerDataTableProps } from "@/components/table/server-data-table";
import { Button, cn, Dash, FIELD, IconButton, Spinner } from "@/components/table/ui";
import type { Row } from "@/lib/tables/shared";
import { addGtpFiles, dropGtpFile, saveGtpField, saveGtpTitleBlock } from "./actions";
import { CompareSheet } from "./_compare";
import { PreviewSheet, type AutoTable } from "./_preview";

// The cells of the gtp-dockets table that are buttons (laser-gtp-generation components/data-table/data-table-row.tsx,
// auto-gtp-cell.tsx, review-cell.tsx and its two dialogs), on the shared table. A reader without the edit.gtp right
// sees the same row with no buttons. Orientation and the Excel / Auto choice are per browser, as in the old app.

type Orientation = "portrait" | "landscape";
type Source = "excel" | "auto";
type FileRef = { id: string; name: string };
type Pick = { orientation?: Orientation; source?: Source };
/** What the row's buttons need, read once from the row. */
type Docket = {
  id: string; docket: string; utility: string; party: string; tenderNo: string; projectRef: string; project: string;
  files: FileRef[]; hasDraft: boolean; orientation: Orientation; source: Source; version: number;
};

const str = (v: Row[string] | undefined) => (v === null || v === undefined ? "" : String(v));
function list<T>(v: Row[string] | undefined): T[] {
  try {
    const x = JSON.parse(str(v) || "[]");
    return Array.isArray(x) ? x : [];
  } catch {
    return [];
  }
}
const link = "font-medium text-accent-ink hover:underline";
const muted = "text-xs text-ink-2";

/** One running thing per cell: `busy` while it runs, then what went wrong (or a word that it worked). */
function useRun() {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const run = async (fn: () => Promise<string | void>) => {
    setBusy(true);
    setNote(null);
    try {
      const done = await fn();
      if (done) setNote({ ok: true, text: done });
    } catch (e) {
      setNote({ ok: false, text: (e as Error).message || "That did not work. Try again." });
    } finally {
      setBusy(false);
    }
  };
  return { busy, note, run };
}
const Note = ({ note }: { note: { ok: boolean; text: string } | null }) =>
  note ? (
    <span role={note.ok ? "status" : "alert"} className={cn("line-clamp-3 text-xs", note.ok ? "text-ink-2" : "text-bad")} title={note.text}>
      {note.text}
    </span>
  ) : null;

async function post(url: string, body: unknown): Promise<Response> {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error || `Request failed (${res.status})`);
  return res;
}
/** null from a server action = saved. */
const saved = (why: string | null) => {
  if (why) throw new Error(why);
};

/** Asks /api/gtp/generate for the document and saves it under the name the server gives. */
async function download(d: Docket, format: "docx" | "pdf", source: Source | "auto-draft"): Promise<string> {
  const res = await post("/api/gtp/generate", { recordId: d.id, orientation: d.orientation, format, source });
  const name = /filename\*=UTF-8''([^;]+)/.exec(res.headers.get("Content-Disposition") ?? "")?.[1];
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement("a");
  a.href = url;
  a.download = name ? decodeURIComponent(name) : `${d.docket || "GTP"}.${format}`;
  a.click();
  URL.revokeObjectURL(url);
  return res.headers.get("X-Generation-Version") ?? "";
}

// ---------------------------------------------------------------- Excel files
function FilesCell({ d, mayWrite, refresh }: { d: Docket; mayWrite: boolean; refresh: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const { busy, note, run } = useRun();
  const add = (picked: FileList | null) =>
    run(async () => {
      const files = [...(picked ?? [])];
      if (!files.length) return;
      const bad = files.filter((f) => !/\.xlsx?$/i.test(f.name));
      if (bad.length) throw new Error(`Only .xlsx and .xls files are supported: ${bad.map((f) => f.name).join(", ")}`);
      const stored = [];
      // Straight to the store, one after the other: upload order is the order of the tables in the document.
      for (const f of files) {
        const ext = /\.xls$/i.test(f.name) ? "xls" : "xlsx";
        const base = f.name.replace(/\.[^.]+$/, "").replace(/[^\w-]+/g, "_").slice(0, 60) || "file";
        const r = await upload(`gtp/${d.id}/${base}.${ext}`, f, { access: "private", handleUploadUrl: "/api/gtp/upload", contentType: f.type || "application/octet-stream" });
        stored.push({ pathname: r.pathname, name: f.name });
      }
      saved(await addGtpFiles(d.id, stored));
      refresh();
    }).finally(() => {
      if (input.current) input.current.value = "";
    });
  return (
    <div className="flex max-w-56 flex-col gap-1">
      {d.files.length === 0 && !mayWrite && <span className={muted}>No files</span>}
      {d.files.map((f) => (
        <span key={f.id} className="flex items-center gap-1">
          <a href={`/api/gtp/file?id=${encodeURIComponent(f.id)}`} className={cn(link, "min-w-0 flex-1 truncate text-xs")} title={f.name}>
            {f.name}
          </a>
          {mayWrite && (
            <IconButton
              size="sm"
              label={`Remove ${f.name}`}
              disabled={busy}
              onClick={() =>
                window.confirm(`Remove ${f.name} from ${d.docket}?`) &&
                run(async () => {
                  saved(await dropGtpFile(f.id));
                  refresh();
                })
              }
            >
              <Trash2 className="size-3.5" aria-hidden />
            </IconButton>
          )}
        </span>
      ))}
      {mayWrite && (
        <>
          <input ref={input} type="file" multiple accept=".xlsx,.xls" className="hidden" aria-label={`Excel files of ${d.docket}`} onChange={(e) => add(e.target.files)} />
          <Button size="sm" className="self-start" disabled={busy} icon={busy ? <Spinner className="size-3" /> : d.files.length ? <Plus className="size-3.5" aria-hidden /> : <Upload className="size-3.5" aria-hidden />} onClick={() => input.current?.click()}>
            {busy ? "Working..." : d.files.length ? "Add" : "Upload"}
          </Button>
        </>
      )}
      <Note note={note} />
    </div>
  );
}

// ---------------------------------------------------------------- AUTO GTP
type Run = { status: "running" | "done" | "failed"; step: string | null; message: string | null; counts: { items?: number; filled?: number; flagged?: number; missing?: number; skipped?: number } | null; hasDraft: boolean };
const AUTO_TONE = { "Draft ready": "good", Running: "warning", Failed: "critical", "Not run": "neutral" } as const;
const AUTO_WORD = { running: "Running", done: "Draft ready", failed: "Failed" } as const;

function AutoCell({ row, d, mayWrite, refresh }: { row: Row; d: Docket; mayWrite: boolean; refresh: () => void }) {
  const { busy, note, run } = useRun();
  // What this browser learnt after the row was read (a start, a progress check): newer than the row, so it is shown instead.
  const [live, setLive] = useState<Run | null>(null);
  let counts: Run["counts"] = null;
  try {
    counts = JSON.parse(str(row.autoCounts) || "null");
  } catch {}
  const word = live ? AUTO_WORD[live.status] : (str(row.autoGtp) as keyof typeof AUTO_TONE) || "Not run";
  const state: Run | null = live ?? (word === "Not run" ? null : { status: word === "Running" ? "running" : word === "Failed" ? "failed" : "done", step: str(row.autoStep) || null, message: str(row.autoMessage) || null, counts, hasDraft: d.hasDraft });
  const running = state?.status === "running";

  // While a run is in progress, ask for its progress every few seconds; when it ends, read the row again.
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(async () => {
      const res = await fetch(`/api/gtp/auto?recordId=${encodeURIComponent(d.id)}`).catch(() => null);
      const next: Run | null = res?.ok ? ((await res.json().catch(() => null))?.run ?? null) : null;
      if (!next) return;
      setLive(next);
      if (next.status !== "running") refresh();
    }, 4000);
    return () => clearInterval(timer);
  }, [running, d.id, refresh]);

  const c = state?.counts;
  return (
    <div className="flex flex-col items-start gap-1">
      <ToneBadge tone={AUTO_TONE[word] ?? "neutral"}>{word}</ToneBadge>
      {mayWrite && (
        <span className="flex items-center gap-1">
          <Button size="sm" disabled={busy || running || !d.docket} icon={<Sparkles className="size-3.5" aria-hidden />} onClick={() => run(async () => setLive((await (await post("/api/gtp/auto", { recordId: d.id })).json()).run))}>
            {running ? "Running..." : state ? "Run again" : "Generate from data"}
          </Button>
          {(state?.hasDraft || d.hasDraft) && (
            <Button size="sm" variant="ghost" disabled={busy} title="Internal draft with sources, tender requirements and flags. Not for the client." onClick={() => run(async () => void (await download(d, "docx", "auto-draft")))}>
              Draft
            </Button>
          )}
        </span>
      )}
      {running && <span className={muted}>{state.step ?? "Working"}</span>}
      {state?.status === "failed" && (
        <span className="line-clamp-2 text-xs text-bad" title={state.message ?? undefined}>
          {state.message ?? "Failed"}
        </span>
      )}
      {state?.status === "done" && c && (
        <span className={muted} title={c.skipped ? `${c.skipped} docket rows skipped (no ERP item)` : undefined}>
          {c.items} {c.items === 1 ? "item" : "items"} · {c.filled} filled · {c.flagged} flagged · {c.missing} blank
        </span>
      )}
      <Note note={note} />
    </div>
  );
}

// ---------------------------------------------------------------- title block
const MODES = [
  { value: "standard", label: "Standard", about: "OWNER / PROJECT / CONTRACTOR / LOI NO." },
  { value: "custom", label: "Custom", about: "Your own label and value rows" },
  { value: "none", label: "None", about: "No title block in the header" },
] as const;

function TitleBlockForm({ row, d, refresh }: { row: Row; d: Docket; refresh: () => void }) {
  const { busy, note, run } = useRun();
  const [mode, setMode] = useState(MODES.find((m) => m.label === str(row.titleBlock))?.value ?? "standard");
  const [rows, setRows] = useState(() => {
    const stored = list<{ label: string; value: string }>(row.titleRows).map((r) => ({ label: String(r?.label ?? ""), value: String(r?.value ?? "") }));
    return stored.length ? stored : [{ label: "", value: "" }];
  });
  const set = (i: number, k: "label" | "value", v: string) => setRows((p) => p.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        run(async () => {
          saved(await saveGtpTitleBlock(d.id, mode, rows));
          refresh();
          return "Saved.";
        });
      }}
    >
      <p className="text-sm text-ink-2">The title block in the header of the GTP document of {d.docket}.</p>
      <fieldset className="space-y-2">
        <legend className="mb-1 text-sm font-medium">Type</legend>
        {MODES.map((m) => (
          <label key={m.value} className="flex cursor-pointer items-start gap-2 text-sm">
            <input type="radio" name="mode" className="mt-1" checked={mode === m.value} onChange={() => setMode(m.value)} />
            <span>
              <span className="font-medium">{m.label}</span>
              <span className="block text-xs text-ink-2">{m.about}</span>
            </span>
          </label>
        ))}
      </fieldset>
      {mode === "custom" && (
        <fieldset className="space-y-2">
          <legend className="mb-1 text-sm font-medium">Custom rows</legend>
          {rows.map((r, i) => (
            <div key={i} className="flex items-center gap-2">
              <input className={cn(FIELD, "h-8")} aria-label={`Label of row ${i + 1}`} placeholder="Label" maxLength={200} value={r.label} onChange={(e) => set(i, "label", e.target.value)} />
              <input className={cn(FIELD, "h-8")} aria-label={`Value of row ${i + 1}`} placeholder="Value" maxLength={500} value={r.value} onChange={(e) => set(i, "value", e.target.value)} />
              <IconButton label={`Remove row ${i + 1}`} onClick={() => setRows((p) => p.filter((_, j) => j !== i))}>
                <Trash2 className="size-3.5" aria-hidden />
              </IconButton>
            </div>
          ))}
          <Button size="sm" disabled={rows.length >= 12} icon={<Plus className="size-3.5" aria-hidden />} onClick={() => setRows((p) => [...p, { label: "", value: "" }])}>
            Add row
          </Button>
        </fieldset>
      )}
      <div className="flex items-center gap-3">
        <Button type="submit" variant="primary" disabled={busy}>
          {busy ? "Saving..." : "Save"}
        </Button>
        <Note note={note} />
      </div>
    </form>
  );
}

// ---------------------------------------------------------------- generate
function GenerateCell({ d, mayWrite, pick, refresh }: { d: Docket; mayWrite: boolean; pick: (p: Pick) => void; refresh: () => void }) {
  const { busy, note, run } = useRun();
  const [format, setFormat] = useState<"docx" | "pdf">("docx");
  const excel = d.files.length > 0;
  const version = d.version > 0 ? <span className={muted}>v{d.version}</span> : null;
  if (!mayWrite) return version ?? <span className={muted}>Not generated</span>;
  const select = cn(FIELD, "h-7 w-auto px-1.5 text-xs");
  return (
    <div className="flex flex-col items-start gap-1">
      <span className="flex flex-wrap items-center gap-1">
        <select className={select} aria-label={`Format of the GTP of ${d.docket}`} value={format} onChange={(e) => setFormat(e.target.value as "docx" | "pdf")}>
          <option value="docx">DOCX</option>
          <option value="pdf">PDF</option>
        </select>
        {/* A docket with both Excel files and an auto draft: the user says which one the document is built from. */}
        {excel && d.hasDraft && (
          <select className={select} aria-label={`Source of the GTP of ${d.docket}`} value={d.source} onChange={(e) => pick({ source: e.target.value as Source })}>
            <option value="excel">Excel</option>
            <option value="auto">Auto</option>
          </select>
        )}
        <Button
          size="sm"
          variant="primary"
          disabled={busy || (!excel && !d.hasDraft)}
          title={!excel && !d.hasDraft ? "Upload the Excel files or run AUTO GTP first" : d.source === "auto" ? "Built from the AUTO GTP draft" : "Built from the uploaded Excel files"}
          onClick={() =>
            run(async () => {
              const v = await download(d, format, d.source);
              refresh();
              return `GTP ${format.toUpperCase()} v${v} generated`;
            })
          }
        >
          {busy ? "Generating..." : "Generate"}
        </Button>
        {version}
      </span>
      <Note note={note} />
    </div>
  );
}

// ---------------------------------------------------------------- review
const REVIEW_TONE = { "In review": "warning", Approved: "good", "Sent to client": "accent" } as const;
// laser-gtp-generation components/dialogs/send-mail-dialog.tsx REVIEWER_EMAIL: where a GTP goes for review unless the sender changes it.
const REVIEWER_EMAIL = "puja.agarwal@laserpowerinfra.com";

function MailForm({ kind, d, reviewVersion, sender, refresh }: { kind: "review" | "client"; d: Docket; reviewVersion: number; sender: string; refresh: () => void }) {
  const { busy, note, run } = useRun();
  const isReview = kind === "review";
  const from = sender || "Laser Power & Infra Limited";
  const [to, setTo] = useState(isReview ? REVIEWER_EMAIL : "");
  const [cc, setCc] = useState("");
  const [subject, setSubject] = useState(isReview ? `GTP for review – ${d.docket}${d.utility ? ` – ${d.utility}` : ""}` : `Guaranteed Technical Particulars (GTP) – ${d.tenderNo || d.projectRef || d.docket}`);
  const [message, setMessage] = useState(
    isReview
      ? `Dear Team,\n\nPlease find attached the GTP for docket ${d.docket}${d.utility ? ` (${[d.utility, d.party].filter(Boolean).join(" / ")})` : ""} for your review.\n\nKindly confirm, or share the changes required, so that it can be sent to the client.\n\nRegards,\n${from}`
      : `Dear Sir/Madam,\n\nPlease find attached the Guaranteed Technical Particulars (GTP)${d.project ? ` for ${d.project}` : ""}.\n\nKindly review and let us know if anything further is required.\n\nRegards,\n${from}${sender ? "\nLaser Power & Infra Limited" : ""}`,
  );
  const [sent, setSent] = useState(false);
  const field = "flex flex-col gap-1 text-sm font-medium text-ink-2";
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        run(async () => {
          const { review } = await (await post("/api/gtp/review", { recordId: d.id, action: kind, orientation: d.orientation, source: d.source, to, cc, subject, message })).json();
          setSent(true);
          refresh();
          return `GTP v${review.version} sent ${isReview ? "for review" : "to the client"}: ${review.sentTo}`;
        });
      }}
    >
      <p className="text-sm text-ink-2">
        {isReview ? `A new ${d.orientation} PDF of ${d.docket} is generated from the ${d.source === "auto" ? "AUTO GTP draft" : "Excel files"} and attached.` : `The approved PDF (v${reviewVersion}) of ${d.docket} is attached.`} The mail goes out when you press Send.
      </p>
      <label className={field}>
        To
        <input className={cn(FIELD, "h-8")} required value={to} onChange={(e) => setTo(e.target.value)} placeholder={isReview ? "reviewer@laserpowerinfra.com" : "client@example.com"} />
      </label>
      <label className={field}>
        CC (optional, comma separated)
        <input className={cn(FIELD, "h-8")} value={cc} onChange={(e) => setCc(e.target.value)} />
      </label>
      <label className={field}>
        Subject
        <input className={cn(FIELD, "h-8")} required value={subject} onChange={(e) => setSubject(e.target.value)} />
      </label>
      <label className={field}>
        Message
        <textarea className={cn(FIELD, "resize-y py-2")} required rows={9} value={message} onChange={(e) => setMessage(e.target.value)} />
      </label>
      <div className="flex items-center gap-3">
        {/* Once sent, the button stays off: a second press would mail the same people again. */}
        <Button type="submit" variant="primary" disabled={busy || sent || !to.trim() || !subject.trim() || !message.trim()}>
          {busy ? (isReview ? "Generating and sending..." : "Sending...") : sent ? "Sent" : "Send"}
        </Button>
        <Note note={note} />
      </div>
    </form>
  );
}

function ReviewCell({ row, d, mayWrite, sender, refresh }: { row: Row; d: Docket; mayWrite: boolean; sender: string; refresh: () => void }) {
  const { busy, note, run } = useRun();
  const stage = str(row.reviewStage);
  const word = str(row.review) as keyof typeof REVIEW_TONE;
  const version = Number(row.reviewVersion ?? 0);
  const noFiles = d.files.length === 0 && !d.hasDraft;
  const badge = stage ? (
    <span title={`${str(row.reviewSentTo) ? `${str(row.reviewSentTo)} · ` : ""}${row.reviewAt ? new Date(str(row.reviewAt)).toLocaleString() : ""}`}>
      <ToneBadge tone={REVIEW_TONE[word] ?? "neutral"}>
        {word} · v{version}
      </ToneBadge>
    </span>
  ) : null;
  if (!mayWrite) return badge ?? <span className={muted}>Not sent</span>;
  const mail = (kind: "review" | "client", label: string) => (
    // Keyed by stage: after a step the sheet is a new one, with that step's text.
    <SettingsSheet key={`${kind}:${stage}:${version}`} size="sm" icon={<Mail className="size-3.5" aria-hidden />} label={label} title={kind === "review" ? `Send for review – ${d.docket}` : `Send to client – ${d.docket}`} disabled={kind === "review" && noFiles}>
      <MailForm kind={kind} d={d} reviewVersion={version} sender={sender} refresh={refresh} />
    </SettingsSheet>
  );
  return (
    <div className="flex flex-col items-start gap-1">
      {badge}
      <span className="flex flex-wrap items-center gap-1" title={noFiles ? "Upload the Excel files or run AUTO GTP first" : undefined}>
        {stage === "review" ? (
          <>
            <Button
              size="sm"
              variant="primary"
              disabled={busy}
              onClick={() =>
                window.confirm(`Mark GTP v${version} of ${d.docket} as approved for the client?`) &&
                run(async () => {
                  await post("/api/gtp/review", { recordId: d.id, action: "approve" });
                  refresh();
                })
              }
            >
              {busy ? "Approving..." : "Approve"}
            </Button>
            {mail("review", "Resend")}
          </>
        ) : stage === "approved" ? (
          <>
            {mail("client", "Send to client")}
            {mail("review", "Revise")}
          </>
        ) : (
          mail("review", stage ? "New review" : "Send for review")
        )}
      </span>
      <Note note={note} />
    </div>
  );
}

// ---------------------------------------------------------------- the table
export function GtpTable({ props, auto, compare, mayWrite, sender }: { props: ServerDataTableProps; auto: AutoTable; compare: AutoTable; mayWrite: boolean; sender: string }) {
  const router = useRouter();
  const [refresh] = useState(() => () => router.refresh());
  const [picks, setPicks] = useState<Record<string, Pick>>({});
  const docket = (r: Row): Docket => {
    const id = str(r.id);
    const files = list<FileRef>(r.files);
    const hasDraft = r.hasDraft === true;
    const picked = picks[id]?.source;
    return {
      id, files, hasDraft,
      docket: str(r.docketNumber), utility: str(r.utility), party: str(r.partyName), tenderNo: str(r.enquiryTenderNo), projectRef: str(r.projectRefNo), project: str(r.project),
      orientation: picks[id]?.orientation ?? "portrait",
      // The pick if still possible, else Excel first (laser-gtp-generation store/slices/dataSlice.ts gtpSources).
      source: picked === "auto" && hasDraft ? "auto" : picked === "excel" && files.length ? "excel" : files.length || !hasDraft ? "excel" : "auto",
      version: Number(r.version ?? 0),
    };
  };
  const pick = (id: string) => (p: Pick) => setPicks((all) => ({ ...all, [id]: { ...all[id], ...p } }));
  const cell = (render: (r: Row, d: Docket) => ReactNode) => (r: Row) => render(r, docket(r));
  return (
    <ServerDataTable
      {...props}
      edit={mayWrite ? { key: "id", save: saveGtpField } : undefined}
      cells={{
        excelFiles: cell((r, d) => <FilesCell d={d} mayWrite={mayWrite} refresh={refresh} />),
        autoGtp: cell((r, d) => <AutoCell row={r} d={d} mayWrite={mayWrite} refresh={refresh} />),
        // The docket's Real GTP files: the Drive links of the GTP sheet (lib/gtp/real-sheet.ts), listed by the daily job or "Reload Real GTPs".
        // The Preview button is for every reader, with or without the edit.gtp right: it only reads. It opens the Real GTP beside the AUTO GTP.
        realGtps: cell((r, d) => {
          const files = list<FileRef>(r.realFiles);
          if (!files.length && !d.hasDraft) return <Dash />;
          return (
            <div className="flex flex-col items-start gap-1">
              {files.length > 0 && (
                <span className="flex max-h-20 max-w-48 flex-col gap-0.5 overflow-y-auto">
                  {files.map((f) => (
                    <a key={f.id} href={`/api/gtp/real?id=${encodeURIComponent(f.id)}`} target="_blank" rel="noopener noreferrer" title={f.name} className={cn(link, "truncate text-xs")}>
                      {f.name}
                    </a>
                  ))}
                </span>
              )}
              <PreviewSheet recordId={d.id} docket={d.docket} files={files} hasDraft={d.hasDraft} auto={auto} />
            </div>
          );
        }),
        // Compare is for every reader too: it opens the docket's last stored comparison; running one needs the edit.gtp right (checked on the server).
        compare: cell((r, d) => {
          const files = list<FileRef>(r.realFiles);
          if (!files.length || !d.hasDraft) return <span className={muted}>{files.length ? "No AUTO GTP draft yet" : "No Real GTP file"}</span>;
          return <CompareSheet recordId={d.id} docket={d.docket} files={files} mayWrite={mayWrite} table={compare} />;
        }),
        orientation: cell((r, d) =>
          mayWrite ? (
            <select className={cn(FIELD, "h-7 w-auto px-1.5 text-xs")} aria-label={`Page orientation of the GTP of ${d.docket}`} value={d.orientation} onChange={(e) => pick(d.id)({ orientation: e.target.value as Orientation })}>
              <option value="portrait">Portrait</option>
              <option value="landscape">Landscape</option>
            </select>
          ) : (
            <Dash />
          ),
        ),
        titleBlock: cell((r, d) =>
          mayWrite ? (
            <SettingsSheet size="sm" icon={<FileText className="size-3.5" aria-hidden />} label={str(r.titleBlock) || "Standard"} title={`Title block – ${d.docket}`}>
              <TitleBlockForm row={r} d={d} refresh={refresh} />
            </SettingsSheet>
          ) : (
            str(r.titleBlock)
          ),
        ),
        generate: cell((r, d) => <GenerateCell d={d} mayWrite={mayWrite} pick={pick(d.id)} refresh={refresh} />),
        review: cell((r, d) => <ReviewCell row={r} d={d} mayWrite={mayWrite} sender={sender} refresh={refresh} />),
      }}
    />
  );
}

"use client";

import { ToggleBadge } from "@/components/ui/badge";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FileSpreadsheet, FileUp, Upload, X } from "lucide-react";
import { Button, IconButton } from "@/components/ui/button";
import { Field, Select } from "@/components/ui/field";
import { Sheet } from "@/components/ui/sheet";
import { isValidCategorySelection, TENDER_CATEGORIES, TENDER_SUBCATEGORIES, type TenderCategory } from "@/lib/tenderexec/tender-categories";

// The source's Upload menu (components/v2/tenders/toolbar.tsx UploadDialog + lib/slices/uploadSlice.ts, user 18-Dec-26): tender
// files are read into tender_merged (/api/tender-desk/upload: the column mappings, the tender match by reference no, the deadline
// shift of lib/tenderexec/tender-upsert.ts); result files update the matching tenders (/api/tender-desk/upload-result). One file
// per request, in turn, as there. Rows the server refuses come back as a spreadsheet to fix and upload again.
type Mode = "parse" | "result";
type Rejected = { fileName: string; sheetName: string; reason: string; row: Record<string, unknown> };
type FileResult = { fileName: string; totalCount: number; excludedCount?: number; totalErrors: string[]; rejected?: Rejected[] };
type Line = { file: string; ok: boolean; text: string };

const size = (b: number) => (b < 1024 ? `${b} B` : b < 1048576 ? `${(b / 1024).toFixed(1)} KB` : `${(b / 1048576).toFixed(1)} MB`);

async function downloadRejected(rows: Rejected[]) {
  const XLSX = await import("xlsx");
  const data = rows.map((r) => ({ "Source File": r.fileName, Sheet: r.sheetName, "Rejection Reason": r.reason, ...r.row }));
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(data), "Rejected Tenders");
  XLSX.writeFile(book, `rejected-tenders-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

function UploadSheet({ onClose }: { onClose: () => void }) {
  // Nothing is chosen for the reader: the two kinds of file go to different places.
  const [mode, setMode] = useState<Mode | null>(null);
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [category, setCategory] = useState("");
  const [subCategory, setSubCategory] = useState("");
  const [busy, setBusy] = useState(false);
  const [lines, setLines] = useState<Line[]>([]);
  const subs = TENDER_SUBCATEGORIES[category as TenderCategory] ?? [];
  const ready = files.length > 0 && (mode === "result" || (mode === "parse" && isValidCategorySelection(category, subCategory)));
  const add = (list: FileList | null) => list && setFiles((f) => [...f, ...[...list].filter((x) => /\.xlsx?$/i.test(x.name))]);

  const submit = async () => {
    setBusy(true);
    setLines([]);
    const rejected: Rejected[] = [];
    for (const file of files) {
      const body = new FormData();
      body.append("files", file);
      if (mode === "parse") {
        body.append("category", category);
        if (subCategory) body.append("subCategory", subCategory);
      }
      try {
        const res = await fetch(mode === "parse" ? "/api/tender-desk/upload" : "/api/tender-desk/upload-result", { method: "POST", body });
        const data = (await res.json().catch(() => ({}))) as { error?: string; results?: FileResult[] };
        const r = data.results?.[0];
        if (!res.ok || !r) {
          setLines((l) => [...l, { file: file.name, ok: false, text: data.error || `Upload error (${res.status})` }]);
          continue;
        }
        rejected.push(...(r.rejected ?? []));
        const errors = r.totalErrors.length ? `, ${r.totalErrors.length} error(s)` : "";
        const text = mode === "parse" ? `${r.totalCount} read, ${r.excludedCount ?? 0} excluded${errors}` : `${r.totalCount} updated${errors}`;
        setLines((l) => [...l, { file: file.name, ok: true, text }]);
      } catch {
        setLines((l) => [...l, { file: file.name, ok: false, text: "Network error. Please try again." }]);
      }
    }
    if (rejected.length) {
      await downloadRejected(rejected);
      setLines((l) => [...l, { file: "Rejected rows", ok: false, text: `${rejected.length} row(s) refused: downloaded as a spreadsheet to fix and upload again` }]);
    }
    setFiles([]);
    setBusy(false);
    router.refresh();
  };

  return (
    <Sheet open onClose={onClose} title="Upload" width="36rem">
      <div className="space-y-3">
        <div role="group" aria-label="What the files hold" className="flex flex-wrap items-center gap-1.5">
          <ToggleBadge on={mode === "parse"} onClick={() => !busy && setMode("parse")}>Tenders</ToggleBadge>
          <ToggleBadge on={mode === "result"} onClick={() => !busy && setMode("result")}>Results</ToggleBadge>
          <span className="text-xs text-ink-2">{mode === "parse" ? "Adds new tenders to the list" : mode === "result" ? "Updates the result of tenders already in the list" : "Choose what the files hold"}</span>
        </div>
        <p className="text-label text-ink-2">Excel files, .xlsx or .xls</p>
        <input ref={input} type="file" multiple accept=".xlsx,.xls" className="sr-only" tabIndex={-1} onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
        <button
          type="button"
          disabled={busy}
          onClick={() => input.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => { e.preventDefault(); add(e.dataTransfer.files); }}
          className="flex w-full flex-col items-center gap-1.5 rounded-panel border border-dashed border-line-2 px-4 py-8 text-ink-2 enabled:hover:bg-hover"
        >
          <FileUp className="size-5" aria-hidden />
          <span>Choose files or drag them here</span>
        </button>
        {files.length > 0 && (
          <ul className="flex flex-col">
            {files.map((f, i) => (
              <li key={f.name + f.size + i} className="flex items-center gap-2 border-b border-line py-1.5 last:border-b-0">
                <FileSpreadsheet className="size-4 shrink-0 text-ink-3" aria-hidden />
                <span className="min-w-0 flex-1 truncate">{f.name}</span>
                <span className="shrink-0 text-xs tabular-nums text-ink-3">{size(f.size)}</span>
                <IconButton label={`Remove ${f.name}`} disabled={busy} onClick={() => setFiles((x) => x.filter((_, j) => j !== i))}>
                  <X className="size-3.5" />
                </IconButton>
              </li>
            ))}
          </ul>
        )}
        {mode === "parse" && files.length > 0 && (
          <div className="grid grid-cols-2 gap-2">
            <Field label="Category">
              <Select value={category} disabled={busy} onChange={(e) => { setCategory(e.target.value); setSubCategory(""); }}>
                <option value="">Select category</option>
                {Object.values(TENDER_CATEGORIES).map((c) => <option key={c} value={c}>{c}</option>)}
              </Select>
            </Field>
            <Field label="Subcategory">
              <Select value={subCategory} disabled={busy || subs.length === 0} onChange={(e) => setSubCategory(e.target.value)}>
                <option value="">{subs.length ? "Select subcategory" : "None for this category"}</option>
                {subs.map((s) => <option key={s} value={s}>{s}</option>)}
              </Select>
            </Field>
          </div>
        )}
        {lines.length > 0 && (
          <ul role="status" className="space-y-1 text-label">
            {lines.map((l, i) => (
              <li key={i} className={l.ok ? "text-ink" : "text-bad"}>
                <span className="font-medium">{l.file}</span>: {l.text}
              </li>
            ))}
          </ul>
        )}
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="quiet" onClick={onClose}>Close</Button>
          <Button variant="primary" disabled={!ready} loading={busy} onClick={() => void submit()}>
            {busy ? "Reading..." : mode === "result" ? `Upload result for ${files.length} file${files.length === 1 ? "" : "s"}` : `Parse ${files.length} file${files.length === 1 ? "" : "s"}`}
          </Button>
        </div>
      </div>
    </Sheet>
  );
}

/** The one Upload button (user, 25-Dec-26); its window asks which kind of file it is. Shown to whoever may change the tender desk. */
export function UploadButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}><Upload className="size-4" aria-hidden />Upload</Button>
      {open && <UploadSheet onClose={() => setOpen(false)} />}
    </>
  );
}

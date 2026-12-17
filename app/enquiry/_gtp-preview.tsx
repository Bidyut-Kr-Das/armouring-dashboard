"use client";

import { Eye } from "lucide-react";
import { useEffect, useState } from "react";
import { ServerDataTable, type ServerDataTableProps } from "@/components/table/server-data-table";
import { cn, FIELD, Spinner } from "@/components/table/ui";
import { SettingsSheet } from "@/components/ui/sheet";
import { tableUrl } from "@/lib/tables/client";

// The preview window of a docket on the Enquiry desk (user, 14-Dec-26): the Real GTP (a file on the docket's Smartsheet row,
// read through /api/gtp/preview) beside the AUTO GTP (the values of the newest finished draft, on the shared table
// "gtp-auto-values"). Read-only: it changes nothing and sends nothing. Side by side on a wide screen, one above the other on a narrow one.

/** What the AUTO GTP table needs besides its first page (made on the server, ./_desk.tsx). */
export type AutoTable = Pick<ServerDataTableProps, "table" | "machine" | "title" | "columns" | "defaultSort" | "defaultSize">;
type FileRef = { id: string; name: string };
type Shown = { id: string; html?: string; url?: string; image?: boolean; error?: string };

const pane = "flex min-w-0 flex-col gap-2";
const heading = "text-label font-semibold text-ink";
const plain = "text-sm text-ink-2";
const frame = "h-[calc(100dvh-11rem)] min-h-80 w-full rounded-control border border-line bg-white";
const Loading = ({ what }: { what: string }) => (
  <p role="status" className={cn(plain, "flex items-center gap-2")}>
    <Spinner className="size-3.5" /> Reading {what}...
  </p>
);

function RealPane({ files }: { files: FileRef[] }) {
  const [id, setId] = useState(files[0]?.id ?? "");
  const [shown, setShown] = useState<Shown | null>(null);
  const file = files.find((f) => f.id === id);

  useEffect(() => {
    if (!id) return;
    const stop = new AbortController();
    let url = "";
    fetch(`/api/gtp/preview?id=${encodeURIComponent(id)}`, { signal: stop.signal })
      .then(async (res) => {
        const type = res.headers.get("Content-Type") ?? "";
        const json = type.startsWith("application/json") ? await res.json().catch(() => null) : null;
        if (!res.ok) return setShown({ id, error: json?.error || `The file could not be read (${res.status}).` });
        if (json) return setShown({ id, html: String(json.html ?? "") });
        url = URL.createObjectURL(await res.blob());
        setShown({ id, url, image: type.startsWith("image/") });
      })
      .catch((e) => stop.signal.aborted || setShown({ id, error: (e as Error).message || "The file could not be read." }));
    return () => {
      stop.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [id]);

  const now = shown?.id === id ? shown : null;
  return (
    <section aria-label="Real GTP" className={pane}>
      <h3 className={heading}>Real GTP</h3>
      {!file ? (
        <p className={plain}>No Real GTP file is attached to this docket in Smartsheet.</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            {files.length > 1 ? (
              <select className={cn(FIELD, "h-8 w-auto max-w-full flex-1 text-xs")} aria-label="Real GTP file to preview" value={id} onChange={(e) => setId(e.target.value)}>
                {files.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            ) : (
              <span className="min-w-0 flex-1 truncate text-xs text-ink-2" title={file.name}>
                {file.name}
              </span>
            )}
            <a href={`/api/gtp/real?id=${encodeURIComponent(id)}`} target="_blank" rel="noopener noreferrer" className="text-xs font-medium text-accent-ink hover:underline">
              Download
            </a>
          </div>
          {!now ? (
            <Loading what="the file" />
          ) : now.error ? (
            <p role="alert" className={plain}>
              {now.error}
            </p>
          ) : now.html !== undefined ? (
            // A Word file, made into plain HTML on the server. No script runs and nothing loads in this frame.
            <iframe sandbox="" srcDoc={now.html} title={`Real GTP: ${file.name}`} className={frame} />
          ) : now.image ? (
            // eslint-disable-next-line @next/next/no-img-element -- a private file held in the browser's memory, not a site image
            <img src={now.url} alt={`Real GTP: ${file.name}`} className="max-h-[calc(100dvh-11rem)] w-full rounded-control border border-line bg-white object-contain" />
          ) : (
            <iframe src={now.url} title={`Real GTP: ${file.name}`} className={frame} />
          )}
        </>
      )}
    </section>
  );
}

function AutoPane({ recordId, hasDraft, auto }: { recordId: string; hasDraft: boolean; auto: AutoTable }) {
  const [page, setPage] = useState<ServerDataTableProps["initial"] | "failed" | null>(null);
  const first = tableUrl(auto.table, { machine: auto.machine, key: recordId, page: 1, size: auto.defaultSize, sort: null, dir: "desc", filters: {}, text: {}, range: {} });
  useEffect(() => {
    if (!hasDraft) return;
    const stop = new AbortController();
    fetch(first, { signal: stop.signal })
      .then(async (res) => setPage(res.ok ? await res.json() : "failed"))
      .catch(() => stop.signal.aborted || setPage("failed"));
    return () => stop.abort();
  }, [first, hasDraft]);
  return (
    <section aria-label="AUTO GTP" data-fit-pane className={cn(pane, "pb-5")}>
      <h3 className={heading}>AUTO GTP</h3>
      {!hasDraft ? (
        <p className={plain}>This docket has no finished AUTO GTP draft yet.</p>
      ) : page === "failed" ? (
        <p role="alert" className={plain}>
          The AUTO GTP draft could not be read. Close the preview and open it again.
        </p>
      ) : !page ? (
        <Loading what="the draft" />
      ) : (
        <>
          <p className="text-xs text-ink-2">The newest finished draft, with its sources and flags. Internal: not the document for the client.</p>
          <ServerDataTable {...auto} initial={page} version="preview" scopeKey={recordId} />
        </>
      )}
    </section>
  );
}

/** The row's Preview button and its window. */
export function PreviewSheet({ recordId, docket, files, hasDraft, auto }: { recordId: string; docket: string; files: FileRef[]; hasDraft: boolean; auto: AutoTable }) {
  return (
    <SettingsSheet wide size="sm" icon={<Eye className="size-3.5" aria-hidden />} label="Preview" title={`GTP preview – ${docket}`}>
      <div className="-mb-5 grid gap-6 xl:grid-cols-2">
        <RealPane files={files} />
        <AutoPane recordId={recordId} hasDraft={hasDraft} auto={auto} />
      </div>
    </SettingsSheet>
  );
}

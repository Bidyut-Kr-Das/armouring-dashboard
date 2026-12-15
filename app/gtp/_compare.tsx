"use client";

import { GitCompareArrows } from "lucide-react";
import { useEffect, useState } from "react";
import { ServerDataTable, ToneBadge, type ServerDataTableProps } from "@/components/table/server-data-table";
import { Button, cn, FIELD, Spinner } from "@/components/table/ui";
import { NotConnected } from "@/components/ui/not-connected";
import { SettingsSheet } from "@/components/ui/sheet";
import { tableUrl } from "@/lib/tables/client";
import type { AutoTable } from "./_preview";

// The Compare window of a docket on the GTP page (user, 14-Dec-26): the Real GTP file against the AUTO GTP draft, row by
// row, with the reason for each mismatch. The comparison is made and kept by POST /api/gtp/compare (lib/gtp/desk.ts
// runCompare, lib/gtp/compare.ts) on a click here; this window shows the docket's newest one: a summary, then its rows on
// the shared table "gtp-compare-rows". Every signed-in reader sees it; running it needs the edit.gtp right.

type FileRef = { id: string; name: string };
type Summary = { rows?: number; counts?: Record<string, number>; reasons?: { reason: string; count: number }[]; notes?: string[] };
type Stored = { id: string; fileId: string; fileName: string; summary: Summary | null; createdAt: string; createdBy: string | null; stale: boolean };
type State = { compare: Stored | null } | { error: string; noTable: boolean };

const plain = "text-sm text-ink-2";
const heading = "text-label font-semibold text-ink";
const isWord = (f: FileRef) => /\.(docx|xlsx|xlsm|xls)$/i.test(f.name.trim()); // the files lib/gtp/desk.ts canCompareFile reads

function Compare({ recordId, files, mayWrite, table }: { recordId: string; files: FileRef[]; mayWrite: boolean; table: AutoTable }) {
  const [state, setState] = useState<State | null>(null);
  const [fileId, setFileId] = useState((files.find(isWord) ?? files[0])?.id ?? "");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState("");
  const [page, setPage] = useState<{ id: string; data: ServerDataTableProps["initial"] | null } | null>(null);

  const answer = async (res: Response): Promise<State> => {
    const body = await res.json().catch(() => null);
    return res.ok ? { compare: body?.compare ?? null } : { error: body?.error || `The comparison could not be read (${res.status}).`, noTable: res.status === 503 };
  };

  useEffect(() => {
    const stop = new AbortController();
    fetch(`/api/gtp/compare?recordId=${encodeURIComponent(recordId)}`, { signal: stop.signal })
      .then(async (res) => setState(await answer(res)))
      .catch((e) => stop.signal.aborted || setState({ error: (e as Error).message || "The comparison could not be read.", noTable: false }));
    return () => stop.abort();
  }, [recordId]);

  const stored = state && "compare" in state ? state.compare : null;
  const storedId = stored?.id ?? "";
  const first = tableUrl(table.table, { machine: table.machine, key: recordId, page: 1, size: table.defaultSize, sort: null, dir: "desc", q: "", filters: {}, text: {}, range: {} });
  useEffect(() => {
    if (!storedId) return;
    const stop = new AbortController();
    fetch(first, { signal: stop.signal })
      .then(async (res) => setPage({ id: storedId, data: res.ok ? await res.json() : null }))
      .catch(() => stop.signal.aborted || setPage({ id: storedId, data: null }));
    return () => stop.abort();
  }, [first, storedId]);

  const run = async () => {
    setBusy(true);
    setFailed("");
    try {
      const next = await answer(await fetch("/api/gtp/compare", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ recordId, fileId }) }));
      if ("compare" in next) setState(next);
      else setFailed(next.error);
    } catch (e) {
      setFailed((e as Error).message || "The comparison could not be made.");
    }
    setBusy(false);
  };

  if (!state) {
    return (
      <p role="status" className={cn(plain, "flex items-center gap-2")}>
        <Spinner className="size-3.5" /> Reading the last comparison...
      </p>
    );
  }
  if ("error" in state) {
    return state.noTable ? (
      <NotConnected message={state.error}>The rest of the GTP page does not use this table and works as before.</NotConnected>
    ) : (
      <p role="alert" className={plain}>
        {state.error}
      </p>
    );
  }

  const file = files.find((f) => f.id === fileId);
  const tones = table.columns.find((c) => c.key === "result")?.tones ?? {};
  const summary = stored?.summary ?? {};
  const shown = page?.id === storedId ? page : null;
  return (
    <>
      <section aria-label="Run a comparison" className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          {files.length > 1 ? (
            <select className={cn(FIELD, "h-8 w-auto max-w-full text-xs")} aria-label="Real GTP file to compare" value={fileId} disabled={busy} onChange={(e) => setFileId(e.target.value)}>
              {files.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          ) : (
            <span className="min-w-0 truncate text-xs text-ink-2" title={file?.name}>
              {file?.name}
            </span>
          )}
          {mayWrite && (
            <Button size="sm" variant="primary" disabled={busy || !file || !isWord(file)} onClick={run} icon={busy ? <Spinner className="size-3.5" /> : <GitCompareArrows className="size-3.5" aria-hidden />}>
              {busy ? "Comparing..." : stored ? "Compare again" : "Compare"}
            </Button>
          )}
        </div>
        {file && !isWord(file) && <p className={plain}>This file type cannot be compared yet: a Word (.docx) or Excel (.xlsx, .xls) file is read. Use Preview to compare it by eye.</p>}
        {!mayWrite && <p className={plain}>You can read a comparison, but not run one: that needs the GTP right (ask the admin).</p>}
        {failed && (
          <p role="alert" className="text-sm text-bad">
            {failed}
          </p>
        )}
      </section>

      {!stored ? (
        <p className={plain}>No comparison has been run for this docket yet.</p>
      ) : (
        <>
          <section aria-label="Summary of the comparison" className="space-y-3">
            <p className="text-xs text-ink-2">
              Compared {new Date(stored.createdAt).toLocaleString()} by {stored.createdBy || "unknown"} · {stored.fileName} against the newest AUTO GTP draft of that time.
              {stored.stale && " A newer AUTO GTP draft has been made since: compare again to see it."}
            </p>
            {(summary.notes ?? []).filter((note) => !/^(AUTO.s note: )?AI usage:/i.test(note)).map((note) => (
              <p key={note} className={plain}>
                {note}
              </p>
            ))}
            <p className="flex flex-wrap items-center gap-2">
              {Object.entries(summary.counts ?? {}).map(([result, count]) => (
                <ToneBadge key={result} tone={tones[result] ?? "neutral"}>
                  {result}: {count}
                </ToneBadge>
              ))}
            </p>
            {(summary.reasons ?? []).length > 0 && (
              <div>
                <h3 className={heading}>Main reasons for a mismatch</h3>
                <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-ink-2">
                  {summary.reasons!.map((r) => (
                    <li key={r.reason}>
                      <span className="font-medium text-ink">{r.count} {r.count === 1 ? "row" : "rows"}:</span> {r.reason}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
          {!shown ? (
            <p role="status" className={cn(plain, "flex items-center gap-2")}>
              <Spinner className="size-3.5" /> Reading the rows...
            </p>
          ) : !shown.data ? (
            <p role="alert" className={plain}>
              The rows of the comparison could not be read. Close this window and open it again.
            </p>
          ) : (
            <ServerDataTable {...table} initial={shown.data} version={storedId} scopeKey={recordId} />
          )}
        </>
      )}
    </>
  );
}

/** The row's Compare button and its window. */
export function CompareSheet({ recordId, docket, files, mayWrite, table }: { recordId: string; docket: string; files: FileRef[]; mayWrite: boolean; table: AutoTable }) {
  return (
    <SettingsSheet wide size="sm" icon={<GitCompareArrows className="size-3.5" aria-hidden />} label="Compare" title={`Real GTP against AUTO GTP – ${docket}`}>
      <Compare recordId={recordId} files={files} mayWrite={mayWrite} table={table} />
    </SettingsSheet>
  );
}

"use client";

import { CircleCheck, GitCompareArrows } from "lucide-react";
import { useEffect, useState } from "react";
import { ServerDataTable, type ServerDataTableProps } from "@/components/table/server-data-table";
import { Button, cn, FIELD, Spinner } from "@/components/table/ui";
import { NotConnected } from "@/components/ui/not-connected";
import { SettingsSheet } from "@/components/ui/sheet";
import { tableUrl } from "@/lib/tables/client";
import { PreviewSheet, type AutoTable } from "./_gtp-preview";

// The Compare window of a docket on the Enquiry desk (user, 14-Dec-26): the Real GTP file against the AUTO GTP draft, item by
// item. The comparison is made and kept by POST /api/gtp/compare (lib/gtp/desk.ts runCompare, lib/gtp/compare.ts) on a
// click here, or by itself when the window opens on a docket that has none yet (user, 15-Dec-26); this window shows the docket's newest one: how many values differ in which items, only the mismatches on the
// shared table "gtp-compare-rows", and that everything else matches (user, 15-Dec-26). Every signed-in reader sees it;
// running it needs the edit.gtp right.

type FileRef = { id: string; name: string };
export type Summary = { rows?: number; counts?: Record<string, number>; reasons?: { reason: string; count: number }[]; notes?: string[] };
type Stored = { id: string; fileId: string; fileName: string; summary: Summary | null; createdAt: string; createdBy: string | null; stale: boolean };
type State = { compare: Stored | null } | { error: string; noTable: boolean };
type Item = { value: string; count: number };

const plain = "text-sm text-ink-2";
const isWord = (f: FileRef) => /\.(docx|xlsx|xlxs|xlsm|xlsb|xls|ods|fods|csv)$/i.test(f.name.trim()); // read by code; any other file is read by the AI (lib/gtp/read-any.ts)
const values = (n: number) => `${n} ${n === 1 ? "value" : "values"}`;
const answer = async (res: Response): Promise<State> => {
  const body = await res.json().catch(() => null);
  return res.ok ? { compare: body?.compare ?? null } : { error: body?.error || `The comparison could not be read (${res.status}).`, noTable: res.status === 503 };
};

function Compare({ recordId, docket, files, mayWrite, table, auto: draft, onCompared }: { recordId: string; docket: string; files: FileRef[]; mayWrite: boolean; table: AutoTable; auto: AutoTable; onCompared?: (summary: Summary) => void }) {
  const [state, setState] = useState<State | null>(null);
  const [fileId, setFileId] = useState((files.find(isWord) ?? files[0])?.id ?? "");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState("");
  const [page, setPage] = useState<{ id: string; data: ServerDataTableProps["initial"] | null; items: Item[] } | null>(null);

  const show = (next: State) => {
    setState(next);
    if ("compare" in next && next.compare) onCompared?.(next.compare.summary ?? {});
  };

  // Makes a comparison and shows it, or says why not.
  const make = async (id: string) => {
    setBusy(true);
    setFailed("");
    try {
      const next = await answer(await fetch("/api/gtp/compare", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ recordId, fileId: id }) }));
      if ("compare" in next) show(next);
      else setFailed(next.error);
    } catch (e) {
      setFailed((e as Error).message || "The comparison could not be made.");
    }
    setBusy(false);
  };
  const run = () => make(fileId);

  // No comparison yet: one is started as the window opens, for a reader who may run it (user, 15-Dec-26).
  const auto = mayWrite ? fileId : "";
  useEffect(() => {
    const stop = new AbortController();
    fetch(`/api/gtp/compare?recordId=${encodeURIComponent(recordId)}`, { signal: stop.signal })
      .then(async (res) => {
        const read = await answer(res);
        show(read);
        if ("compare" in read && !read.compare && auto && !stop.signal.aborted) void make(auto);
      })
      .catch((e) => stop.signal.aborted || setState({ error: (e as Error).message || "The comparison could not be read.", noTable: false }));
    return () => stop.abort();
    // Read once per docket: choosing another file does not read again or start another comparison.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recordId]);

  const stored = state && "compare" in state ? state.compare : null;
  const storedId = stored?.id ?? "";
  // Item by item (user, 15-Dec-26): the items with their count of differences, one chosen in the dropdown, its differences in the table.
  const params = { machine: table.machine, key: recordId, page: 1, size: table.defaultSize, sort: null, dir: "desc" as const, filters: {}, text: {}, range: {} };
  const perItem = tableUrl(table.table, params, { column: "product", oq: "", offset: 0 });
  const [items, setItems] = useState<{ id: string; list: Item[] | null } | null>(null);
  useEffect(() => {
    if (!storedId) return;
    const stop = new AbortController();
    fetch(perItem, { signal: stop.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((facet) => setItems({ id: storedId, list: facet ? ((facet.options ?? []) as Item[]).filter((o) => o.count > 0) : null }))
      .catch(() => stop.signal.aborted || setItems({ id: storedId, list: null }));
    return () => stop.abort();
  }, [perItem, storedId]);
  const list = items?.id === storedId ? items.list : undefined; // undefined: still reading; null: could not be read
  const [chosen, setChosen] = useState("");
  const item = list?.some((o) => o.value === chosen) ? chosen : (list?.[0]?.value ?? "");
  const itemView = { filters: { product: [item] } };
  const first = tableUrl(table.table, { ...params, ...itemView });
  useEffect(() => {
    if (!storedId || !list?.length) return;
    const stop = new AbortController();
    fetch(first, { signal: stop.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => setPage({ id: `${storedId}|${item}`, data, items: [] }))
      .catch(() => stop.signal.aborted || setPage({ id: `${storedId}|${item}`, data: null, items: [] }));
    return () => stop.abort();
  }, [first, storedId, item, list?.length]);

  if (!state) {
    return (
      <p role="status" className={cn(plain, "flex items-center gap-2")}>
        <Spinner className="size-3.5" /> Reading the last comparison...
      </p>
    );
  }
  if ("error" in state) {
    return state.noTable ? (
      <NotConnected message={state.error}>The rest of the page does not use this table and works as before.</NotConnected>
    ) : (
      <p role="alert" className={plain}>
        {state.error}
      </p>
    );
  }

  const file = files.find((f) => f.id === fileId);
  const summary = stored?.summary ?? {};
  const counts = summary.counts ?? {};
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const matched = counts.Match ?? 0;
  const differ = total - matched;
  const shown = page?.id === `${storedId}|${item}` ? page : null;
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
            <Button size="sm" variant="primary" disabled={busy || !file} onClick={run} icon={busy ? <Spinner className="size-3.5" /> : <GitCompareArrows className="size-3.5" aria-hidden />}>
              {busy ? "Comparing..." : stored ? "Compare again" : "Compare"}
            </Button>
          )}
          {/* both GTPs side by side; the file chosen here is the one shown first */}
          <PreviewSheet recordId={recordId} docket={docket} files={[...files].sort((a, b) => Number(b.id === fileId) - Number(a.id === fileId))} hasDraft auto={draft} />
        </div>
        {file && !isWord(file) && mayWrite && <p className={plain}>This file is read by the AI, which takes up to a few minutes.</p>}
        {!mayWrite && <p className={plain}>You can read a comparison, but not run one: that needs the GTP right (ask the admin).</p>}
        {failed && (
          <p role="alert" className="text-sm text-bad">
            {failed}
          </p>
        )}
      </section>

      {!stored ? (
        <p className={plain}>{busy ? "Comparing the Real GTP with the AUTO GTP draft..." : "No comparison has been run for this docket yet."}</p>
      ) : (
        <>
          <section aria-label="About the comparison" className="space-y-1">
            <p className="text-xs text-ink-2">
              Compared {new Date(stored.createdAt).toLocaleString()} by {stored.createdBy || "unknown"} · {stored.fileName} against the newest AUTO GTP draft of that time.
              {stored.stale && " A newer AUTO GTP draft has been made since: compare again to see it."}
            </p>
            {(summary.notes ?? []).filter((note) => !/^(AUTO.s note: )?AI usage:/i.test(note)).map((note) => (
              <p key={note} className={plain}>
                {note}
              </p>
            ))}
          </section>
          {differ === 0 ? (
            <p role="status" className="flex items-center gap-2 rounded-lg bg-good-bg px-4 py-3 text-sm font-medium text-good">
              <CircleCheck className="size-4 shrink-0" aria-hidden />
              Everything matches perfectly: all {values(total)} are the same in the Real GTP and the AUTO GTP.
            </p>
          ) : list === null || (shown && !shown.data) ? (
            <p role="alert" className={plain}>
              The differences could not be read. Close this window and open it again.
            </p>
          ) : !list || !shown?.data ? (
            <p role="status" className={cn(plain, "flex items-center gap-2")}>
              <Spinner className="size-3.5" /> Reading the differences...
            </p>
          ) : (
            <>
              <section aria-label="What differs" className="space-y-2">
                <h3 className="text-base font-semibold text-ink">
                  {differ} {differ === 1 ? "value differs" : "values differ"} in {list.length} {list.length === 1 ? "item" : "items"}
                </h3>
                <label className="flex flex-wrap items-center gap-2 text-sm text-ink-2">
                  <span className="font-medium text-ink">Item</span>
                  <select className={cn(FIELD, "h-8 w-auto max-w-full text-xs")} value={item} onChange={(e) => setChosen(e.target.value)}>
                    {list.map((it) => (
                      <option key={it.value} value={it.value}>
                        {it.value || "No item"} ({it.count} to check)
                      </option>
                    ))}
                  </select>
                </label>
              </section>
              <ServerDataTable key={item} {...table} initial={shown.data} version={storedId} scopeKey={recordId} start={itemView} />
              {matched > 0 && (
                <p className="flex items-center gap-2 text-sm font-medium text-good">
                  <CircleCheck className="size-4 shrink-0" aria-hidden />
                  Everything else ({values(matched)}) is matching perfectly.
                </p>
              )}
            </>
          )}
        </>
      )}
    </>
  );
}

/** The row's Compare button and its window. `onCompared`: the window has a comparison to show, so the row behind it can show it too. */
export function CompareSheet({ recordId, docket, files, mayWrite, table, auto, onCompared }: { recordId: string; docket: string; files: FileRef[]; mayWrite: boolean; table: AutoTable; /** The AUTO GTP's table, for the Preview button. */ auto: AutoTable; onCompared?: (summary: Summary) => void }) {
  return (
    <SettingsSheet wide size="sm" icon={<GitCompareArrows className="size-3.5" aria-hidden />} label="Compare" title={`Real GTP against AUTO GTP – ${docket}`}>
      <Compare recordId={recordId} docket={docket} files={files} mayWrite={mayWrite} table={table} auto={auto} onCompared={onCompared} />
    </SettingsSheet>
  );
}

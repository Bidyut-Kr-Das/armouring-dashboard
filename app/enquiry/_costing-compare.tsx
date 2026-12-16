"use client";

import { GitCompareArrows } from "lucide-react";
import { useEffect, useState } from "react";
import { ServerDataTable, type ServerDataTableProps } from "@/components/table/server-data-table";
import { Button, Spinner } from "@/components/table/ui";
import { SettingsSheet } from "@/components/ui/sheet";
import { tableUrl } from "@/lib/tables/client";
import type { CostingCompareInfo } from "@/lib/tender/costing-compare";
import type { AutoTable } from "../gtp/_preview";

// The Compare window of a docket's costing, as the GTP's (app/gtp/_compare.tsx; user, 16-Dec-26): the auto costing against the costing
// team's uploaded sheet. Opening it makes the comparison when there is none, or a newer revision or sheet has come, for those who may run one.

const plain = "text-sm text-ink-2";
const reading = (text: string) => <p role="status" className={`${plain} flex items-center gap-2`}><Spinner className="size-3.5" /> {text}</p>;
const ask = async (url: string, init?: RequestInit): Promise<{ compare?: CostingCompareInfo | null; error?: string }> => {
  const res = await fetch(url, init).catch(() => null);
  const body = await res?.json().catch(() => null);
  return res?.ok && body ? body : { error: body?.error ?? "The comparison could not be read. Try again." };
};

function Compare({ docket, mayRun, table, onCompared }: { docket: string; mayRun: boolean; table: AutoTable; onCompared: (c: CostingCompareInfo) => void }) {
  const [compare, setCompare] = useState<CostingCompareInfo | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [rows, setRows] = useState<{ at: string; data: ServerDataTableProps["initial"] | null } | null>(null);

  const show = (c: CostingCompareInfo | null) => {
    setCompare(c);
    if (c) onCompared(c);
  };
  const make = async () => {
    setBusy(true);
    setError("");
    const r = await ask("/api/enquiry/costing-compare", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ docket }) });
    if (r.error) setError(r.error);
    else show(r.compare ?? null);
    setBusy(false);
  };
  useEffect(() => {
    const stop = new AbortController();
    void ask(`/api/enquiry/costing-compare?docket=${encodeURIComponent(docket)}`, { signal: stop.signal }).then((r) => {
      if (stop.signal.aborted) return;
      if (r.error) setError(r.error);
      show(r.compare ?? null);
      if (!r.error && mayRun && (!r.compare || r.compare.stale || r.compare.status === "error")) void make();
    });
    return () => stop.abort();
    // Read once per docket.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docket]);

  const at = compare?.status === "ok" ? compare.at : "";
  const first = tableUrl(table.table, { machine: table.machine, key: docket, page: 1, size: table.defaultSize, sort: null, dir: "asc", filters: {}, text: {}, range: {} });
  useEffect(() => {
    if (!at) return;
    const stop = new AbortController();
    fetch(first, { signal: stop.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => setRows({ at, data }))
      .catch(() => stop.signal.aborted || setRows({ at, data: null }));
    return () => stop.abort();
  }, [first, at]);
  const shown = rows?.at === at ? rows : null;

  if (compare === undefined) return reading("Reading the last comparison...");
  return (
    <>
      <div className="space-y-2">
        {mayRun ? (
          <Button size="sm" variant="primary" disabled={busy} onClick={make} icon={busy ? <Spinner className="size-3.5" /> : <GitCompareArrows className="size-3.5" aria-hidden />}>
            {busy ? "Comparing..." : compare ? "Compare again" : "Compare"}
          </Button>
        ) : (
          <p className={plain}>You can read a comparison, but not run one: that needs an enquiry or tender role (ask the admin).</p>
        )}
        {error && <p role="alert" className="text-sm text-bad">{error}</p>}
        {compare && (
          <p className="text-xs text-ink-2">
            Compared {new Date(compare.at).toLocaleString()}{compare.tab && ` · team sheet tab "${compare.tab}"`}{compare.baseDate && ` · team base date ${compare.baseDate}`}.
            {compare.stale && !busy && " A newer auto costing or team sheet has come since: compare again to see it."}
          </p>
        )}
      </div>
      {!compare ? (
        !busy && !error && <p className={plain}>No comparison has been run for this docket yet.</p>
      ) : compare.status === "error" ? (
        !busy && <p role="alert" className="text-sm text-bad">{compare.summary}</p>
      ) : !shown ? (
        reading("Reading the differences...")
      ) : !shown.data ? (
        <p role="alert" className={plain}>The differences could not be read. Close this window and open it again.</p>
      ) : (
        <ServerDataTable {...table} initial={shown.data} version={at} scopeKey={docket} />
      )}
    </>
  );
}

/** The docket row's Compare button and its window. */
export function CostingCompareSheet(props: { docket: string; mayRun: boolean; table: AutoTable; onCompared: (c: CostingCompareInfo) => void }) {
  return (
    <SettingsSheet wide size="sm" icon={<GitCompareArrows className="size-3.5" aria-hidden />} label="Compare" title={`Auto costing against real costing – ${props.docket}`}>
      <Compare {...props} />
    </SettingsSheet>
  );
}

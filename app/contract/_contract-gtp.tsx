"use client";

// Contract GTP (Puja, 18-Dec-26): the contract desk's list with Generate on each contract and its two links, and the list of a contract GTP's
// changes with Accept / Reject on each (lib/tender/contract-gtp.ts, app/api/contract/gtp).
import Link from "next/link";
import { useEffect, useEffectEvent, useState, useTransition } from "react";
import { Check, FileText, ListChecks, Sparkles, Undo2, X } from "lucide-react";
import { ServerDataTable, type ServerDataTableProps } from "@/components/table/server-data-table";
import { Badge } from "@/components/ui/badge";
import { Button as SmallButton } from "@/components/table/ui";
import type { Row } from "@/lib/tables/shared";

const str = (v: unknown) => (v == null ? "" : String(v));
const muted = "text-xs text-ink-2";
const cellBox = "flex flex-col items-start gap-1";
const smallLink = "press inline-flex h-7 items-center gap-1.5 whitespace-nowrap rounded-md px-2 text-xs font-medium text-accent-ink hover:bg-hover";
const TONE: Record<string, "good" | "warning" | "critical" | "neutral"> = { Generated: "good", Generating: "warning", Failed: "critical", "Not made": "neutral" };

type Run = { status: "running" | "done" | "failed"; step: string | null; message: string | null };

/** While a run is in progress, its progress every few seconds (the same /api/gtp/auto the Enquiry desk asks). */
function useRun(recordId: string, running: boolean, done: (run: Run) => void) {
  const [run, setRun] = useState<Run | null>(null);
  const finish = useEffectEvent(done);
  useEffect(() => {
    if (!recordId || !running) return;
    let live = true;
    const ask = async () => {
      const res = await fetch(`/api/gtp/auto?recordId=${encodeURIComponent(recordId)}`).catch(() => null);
      const next: Run | null = res?.ok ? ((await res.json().catch(() => null))?.run ?? null) : null;
      if (!live || !next) return;
      setRun(next);
      if (next.status !== "running") finish(next);
    };
    void ask();
    const timer = setInterval(ask, 4000);
    return () => { live = false; clearInterval(timer); };
  }, [recordId, running]);
  return run;
}

function GtpCell({ r, mayWrite }: { r: Row; mayWrite: boolean }) {
  const contract = str(r.contractNo);
  const [state, setState] = useState<{ status: string; recordId: string; message: string } | null>(null);
  const status = state?.status ?? str(r.gtp), recordId = state?.recordId ?? str(r.gtpRecord), message = state ? state.message : str(r.gtpMessage);
  const [busy, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const running = status === "Generating";
  const run = useRun(recordId, running, (x) => setState({ status: x.status === "done" ? "Generated" : "Failed", recordId, message: x.message ?? "" }));
  const make = () => start(async () => {
    setError(null);
    const res = await fetch("/api/contract/gtp", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ contract }) }).catch(() => null);
    const j = (await res?.json().catch(() => null)) as { error?: string; recordId?: string; note?: string } | null;
    if (!res?.ok || !j?.recordId) { setError(j?.error ?? "The GTP could not be started. Try again."); return; }
    setState({ status: "Generating", recordId: j.recordId, message: j.note ?? "" });
  });
  const ready = status === "Generated" && recordId;
  return (
    <div className={cellBox}>
      <Badge tone={TONE[status] ?? "neutral"}>{status || "Not made"}</Badge>
      <span className="flex flex-wrap items-center gap-1">
        {mayWrite && (
          <SmallButton size="sm" disabled={busy || running} aria-busy={busy} icon={<Sparkles className="size-3.5" aria-hidden />} onClick={make}>
            {running ? "Running..." : busy ? "Working..." : status && status !== "Not made" ? "Generate again" : "Generate"}<span className="sr-only"> the GTP of contract {contract}</span>
          </SmallButton>
        )}
        {ready && (
          <>
            <a href={`/api/contract/gtp-view?record=${encodeURIComponent(recordId)}`} target="_blank" rel="noopener noreferrer" className={smallLink}><FileText className="size-3.5" aria-hidden />GTP</a>
            <Link href={`/contract/gtp-changes?record=${encodeURIComponent(recordId)}`} className={smallLink}><ListChecks className="size-3.5" aria-hidden />Changes and benefits</Link>
          </>
        )}
      </span>
      {running && <span className={muted}>{run?.step ?? "Working"}</span>}
      {(error || (status === "Failed" && message)) && <span role="alert" className="line-clamp-3 text-xs text-bad" title={error ?? message}>{error ?? message}</span>}
      {!error && status !== "Failed" && message && <span className={muted}>{message}</span>}
    </div>
  );
}

/** The Contract GTP list. */
export function ContractGtpTable({ props, mayWrite }: { props: ServerDataTableProps; mayWrite: boolean }) {
  return <ServerDataTable {...props} cells={{ gtp: (r) => <GtpCell key={str(r.contractNo)} r={r} mayWrite={mayWrite} /> }} />;
}

function Decide({ r, record, mayWrite }: { r: Row; record: string; mayWrite: boolean }) {
  const [decision, setDecision] = useState<string | null>(null);
  const shown = decision ?? str(r.decision);
  const [busy, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const send = (choice: "accept" | "reject" | null) => start(async () => {
    setError(null);
    const res = await fetch("/api/contract/gtp", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ record, proposal: str(r.id), choice }) }).catch(() => null);
    const j = (await res?.json().catch(() => null)) as { error?: string } | null;
    if (!res?.ok) { setError(j?.error ?? "Not saved. Try again."); return; }
    setDecision(choice === "accept" ? "Accepted" : choice === "reject" ? "Rejected" : "Waiting");
  });
  if (!mayWrite) return <Badge tone={shown === "Accepted" ? "good" : shown === "Rejected" ? "neutral" : "warning"}>{shown}</Badge>;
  return (
    <div className={cellBox}>
      <span className="flex flex-wrap items-center gap-1">
        {shown === "Waiting" ? (
          <>
            <SmallButton size="sm" disabled={busy} icon={<Check className="size-3.5" aria-hidden />} onClick={() => send("accept")}>Accept</SmallButton>
            <SmallButton size="sm" disabled={busy} icon={<X className="size-3.5" aria-hidden />} onClick={() => send("reject")}>Reject</SmallButton>
          </>
        ) : (
          <>
            <Badge tone={shown === "Accepted" ? "good" : "neutral"}>{shown}</Badge>
            <SmallButton size="sm" disabled={busy} icon={<Undo2 className="size-3.5" aria-hidden />} onClick={() => send(null)}>Undo</SmallButton>
          </>
        )}
      </span>
      {error && <span role="alert" className="text-xs text-bad">{error}</span>}
    </div>
  );
}

/** A contract GTP's changes, each with its decision. */
export function ContractChangesTable({ props, record, mayWrite }: { props: ServerDataTableProps; record: string; mayWrite: boolean }) {
  return <ServerDataTable {...props} cells={{ decision: (r) => <Decide key={str(r.id)} r={r} record={record} mayWrite={mayWrite} /> }} />;
}

"use client";

// The Purchase manager's "New vendors" table (lib/tables/defs-khg-live.ts "khg-new-vendors"), the one shared table, with
// the MD's Use / Don't use on each vendor the auto search found (MD 17-Dec-26: the searches run on the backend; the MD
// only decides which found vendors are used). MD only; other readers see the decision column without the buttons.
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ServerDataTable, type ServerDataTableProps } from "@/components/table/server-data-table";
import { DECISIONS, WAITING, type Decision } from "@/lib/khg/apps/purchase-manager";
import type { Row } from "@/lib/tables/shared";
import { offTitle, useKhgPerms } from "../perms";
import { setVendorDecision } from "./actions-manager";

export function NewVendorsTable({ table }: { table: ServerDataTableProps }) {
  const perms = useKhgPerms();
  return (
    <ServerDataTable
      {...table}
      rowActions={{
        header: "Use this vendor?",
        width: 210,
        cell: (r) => (r.search ? <Decide key={String(r.id)} row={r} md={perms.md} title={offTitle(perms, true)} /> : null),
      }}
    />
  );
}

function Decide({ row, md, title }: { row: Row; md: boolean; title: string | undefined }) {
  const [now, setNow] = useState(String(row.decision ?? WAITING));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const pick = async (decision: Decision) => {
    setBusy(true);
    setErr("");
    try {
      const res = await setVendorDecision({ actionId: crypto.randomUUID(), company: String(row.company), search: String(row.search), decision, shown: now });
      if (res.ok) setNow(decision);
      else setErr(res.message);
    } catch {
      setErr("Could not save. Please try again.");
    }
    setBusy(false);
  };
  return (
    <span className="flex flex-col gap-1">
      <span className="flex items-center gap-2">
        {DECISIONS.map((d) => (
          <Button key={d} variant={now === d ? "primary" : "secondary"} disabled={!md || busy || now === d} title={md ? undefined : title} onClick={() => pick(d)}>
            {d}
          </Button>
        ))}
      </span>
      {now !== String(row.decision ?? WAITING) && <span className="text-xs text-ink-3">Saved: {now}</span>}
      {err && <span className="text-xs text-critical">{err}</span>}
    </span>
  );
}

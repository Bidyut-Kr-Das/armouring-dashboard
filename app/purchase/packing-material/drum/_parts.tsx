"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { ServerDataTable, type ServerDataTableProps } from "@/components/table/server-data-table";
import { Said } from "../../../[plant]/drum-purchase/_parts";
import { confirmEscalation, markEscalated, saveRemark } from "./actions";

/**
 * The PO lines. For a reader who can change the Purchase page: the row's next step in the last column ("Escalated to …",
 * then "… confirmed"), and the Remark cell typed at any stage (its pencil).
 */
export function EscalationTable({ table, mayChange }: { table: ServerDataTableProps; mayChange: boolean }) {
  return (
    <ServerDataTable
      {...table}
      edit={mayChange ? { key: "id", save: saveRemark } : undefined}
      rowActions={
        mayChange
          ? {
              header: "",
              width: 220,
              cell: (r) => {
                const step = { poNo: String(r.poNo), level: Number(r.level), to: String(r.escalateTo) };
                if (r.status === "To escalate") return <Step {...step} label={`Escalated to ${step.to}`} title={`Marks every late line of PO ${step.poNo}`} act={markEscalated} />;
                if (r.status === "Escalated, not confirmed") return <Step {...step} label={`${step.to} confirmed`} title={`Confirms every escalated line of PO ${step.poNo}`} act={confirmEscalation} />;
                return null;
              },
            }
          : undefined
      }
    />
  );
}

function Step({ poNo, level, label, title, act }: { poNo: string; level: number; label: string; title: string; act: (poNo: string, level: number) => Promise<string | null> }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, go] = useTransition();
  return (
    <span className="flex flex-col gap-1">
      <span>
        <Button variant="primary" loading={pending} title={title} onClick={() => go(async () => setError(await act(poNo, level)))}>
          {label}
        </Button>
      </span>
      <Said error={error} />
    </span>
  );
}

"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { ServerDataTable, type ServerDataTableProps } from "@/components/table/server-data-table";
import { Said } from "../../../[plant]/drum-purchase/_parts";
import { confirmEscalation, markEscalated } from "./actions";

/**
 * The PO lines with the reader's own step in the last column: the purchase person says he has escalated a late PO
 * (`raise`), the person it went to says it reached them (`mine`: the levels, from 1, whose sign-in the reader is).
 */
export function EscalationTable({ table, raise, mine }: { table: ServerDataTableProps; raise: boolean; mine: number[] }) {
  return (
    <ServerDataTable
      {...table}
      rowActions={
        raise || mine.length
          ? {
              header: "",
              width: 280,
              cell: (r) => {
                const level = Number(r.level);
                if (r.status === "To escalate" && raise) return <Escalated poNo={String(r.poNo)} level={level} to={String(r.escalateTo)} />;
                if (r.status === "Escalated, not confirmed" && mine.includes(level)) return <Received poNo={String(r.poNo)} level={level} />;
                return null;
              },
            }
          : undefined
      }
    />
  );
}

function Escalated({ poNo, level, to }: { poNo: string; level: number; to: string }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, go] = useTransition();
  return (
    <span className="flex flex-col gap-1">
      <span>
        <Button variant="primary" loading={pending} title={`Marks every late line of PO ${poNo}`} onClick={() => go(async () => setError(await markEscalated(poNo, level)))}>
          {`Escalated to ${to}`}
        </Button>
      </span>
      <Said error={error} />
    </span>
  );
}

function Received({ poNo, level }: { poNo: string; level: number }) {
  const [remark, setRemark] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, go] = useTransition();
  return (
    <span className="flex flex-col gap-1">
      <Input value={remark} onChange={(e) => setRemark(e.target.value)} placeholder="Remark (optional)" maxLength={300} aria-label={`Remark on the escalation of PO ${poNo}`} />
      <span>
        <Button variant="primary" loading={pending} title={`Confirms every escalated line of PO ${poNo}`} onClick={() => go(async () => setError(await confirmEscalation(poNo, level, remark)))}>
          Escalation received
        </Button>
      </span>
      <Said error={error} />
    </span>
  );
}

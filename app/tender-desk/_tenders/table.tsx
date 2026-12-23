"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Lock } from "lucide-react";
import { ServerDataTable, type ServerDataTableProps } from "@/components/table/server-data-table";
import { Select } from "@/components/ui/field";
import type { Row } from "@/lib/tables/shared";
import { saveTender } from "./actions";

export type TenderMode = "find" | "approval" | "home" | "postParticipation" | "notParticipated" | "quotationPending";

const filled = (r: Row, c: string) => String(r[c] ?? "").trim() !== "";
// The source's read-only rules (pre-participation/fields.ts): a docket, contract or quotation number stays once it is set
// after the decision; "Not participated" never edits status, reverse auction or the result of the bid.
const KEPT_ONCE_SET = new Set(["docketNo", "contractNo", "quotationNo"]);
const NEVER_EDITED = new Set([
  "tenderUpdateStatus", "reverseAuctionApplicable", "reverseAuctionStartDate", "reverseAuctionEndDate", "expectedRaDate", "quotationNo",
  "currentStatus", "itemWiseRankEnabled", "ourRank", "ourValue", "nameOfRank1", "valueOfRank1", "nameOfRank2", "valueOfRank2", "nextAction", "remarks",
]);
/** Columns whose save changes other cells (L1 / L2 difference, tender status, RA), so the list reloads. */
const REFRESH = ["ourValue", "valueOfRank1", "valueOfRank2", "bgStatus", "currentStatus", "raQualificationRule", "deadline", "assignedTo", "participated", "docketNo", "category", "website", "emd"];

function locked(mode: TenderMode, developer: boolean) {
  return (r: Row, c: string) => {
    // Assigned on Find only (Prep By is read-only elsewhere); locked once a person is allocated, except for developers (AssigneeCell).
    // APP / APS / APM are given on Decide only (user, 19-Dec-26); elsewhere they are read.
    if (DECISION_FIELDS.includes(c)) return mode !== "approval";
    if (c === "assignedTo") return (mode !== "find" && mode !== "approval") || (filled(r, c) && !developer);
    // Reverse auction follows a set RA qualification rule; a set price basis stays (PriceCell).
    if (c === "reverseAuctionApplicable" && filled(r, "raQualificationRule")) return true;
    if (c === "price" && mode !== "find") return filled(r, c);
    if (mode === "notParticipated") return NEVER_EDITED.has(c) || (KEPT_ONCE_SET.has(c) && filled(r, c));
    if (mode === "postParticipation" || mode === "quotationPending") return KEPT_ONCE_SET.has(c) && filled(r, c);
    return false;
  };
}

const str = (v: unknown) => (v == null ? "" : String(v));

/**
 * APP / APS / APM as the source drew them (components/v2/tenders/cells.tsx DecisionCell, user 18-Dec-26): a Y and an N button;
 * pressing the one already on clears it (NOT_DECIDED). Shown at once, put back if the server refuses.
 * Also Participated? on Prepare (user, 23-Dec-26), which is stored as true / false / empty.
 */
function DecisionButtons({ row, field, mayWrite }: { row: Row; field: string; mayWrite: boolean }) {
  const saved = str(row[field]) || "NOT_DECIDED";
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const value = pending ?? saved;
  const label = field.toUpperCase();
  const [yes, no] = field === "participated" ? ["true", "false"] : ["YES", "NO"];
  const choose = async (choice: string) => {
    const next = value === choice ? "NOT_DECIDED" : choice;
    setPending(next);
    setError(null);
    const why = await saveTender(str(row.id), field, next);
    if (why) {
      setPending(null);
      setError(why);
    }
  };
  const option = (choice: string) => {
    const on = value === choice;
    return (
      <button
        type="button"
        aria-pressed={on}
        aria-label={`${label} ${choice === yes ? "yes" : "no"}`}
        disabled={!mayWrite}
        onClick={() => void choose(choice)}
        className={`press h-6 w-7 rounded-sm text-xs font-semibold ${on ? (choice === yes ? "bg-good-soft text-good ring-1 ring-good" : "bg-bad-soft text-bad ring-1 ring-bad") : "text-ink-3 enabled:hover:bg-hover"} disabled:cursor-not-allowed`}
      >
        {choice === yes ? "Y" : "N"}
      </button>
    );
  };
  return (
    <span className="inline-flex flex-col gap-0.5">
      <span className="inline-flex gap-0.5 rounded-md bg-sunken p-0.5">
        {option(yes)}
        {option(no)}
      </span>
      {error && <span role="alert" className="text-xs text-bad">{error}</span>}
    </span>
  );
}

/** Assigned to as the source drew it (AssigneeCell): a dropdown of the people; locked once someone is allocated, except for developers. */
function AssignCell({ row, people, mayChange }: { row: Row; people: string[]; mayChange: boolean }) {
  const router = useRouter();
  const value = str(row.assignedTo);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!mayChange)
    return value ? (
      <span className="inline-flex items-center gap-1.5" title="Assignment is locked once a person is allocated">
        <span className="truncate">{value}</span>
        <Lock className="size-3 shrink-0 text-ink-3" aria-label="Locked" />
      </span>
    ) : (
      <span className="text-ink-3">Unassigned</span>
    );
  return (
    <span className="inline-flex flex-col gap-0.5">
      <Select
        aria-label="Assign to"
        value={people.includes(value.split(",")[0]?.trim()) ? value.split(",")[0].trim() : ""}
        disabled={saving}
        onChange={async (e) => {
          const name = e.target.value;
          if (!name || name === value) return;
          setSaving(true);
          setError(null);
          const why = await saveTender(str(row.id), "assignedTo", name);
          setSaving(false);
          if (why) setError(why);
          else router.refresh();
        }}
      >
        <option value="">Unassigned</option>
        {people.map((p) => (
          <option key={p} value={p}>{p}</option>
        ))}
      </Select>
      {error && <span role="alert" className="text-xs text-bad">{error}</span>}
    </span>
  );
}

const DECISION_FIELDS = ["app", "aps", "apm"];

/** A tender desk table (lib/tables/defs-tx-tenders.ts); `mayWrite`: its cells are edited as in the Tender Executive Dashboard. */
export function TendersTable({ props, mode, mayWrite, developer, people }: { props: ServerDataTableProps; mode: TenderMode; mayWrite: boolean; developer: boolean; people: string[] }) {
  return (
    <ServerDataTable
      {...props}
      edit={mayWrite ? { key: "id", save: saveTender, options: { assignedTo: people }, locked: locked(mode, developer), refresh: REFRESH } : undefined}
      cells={{
        // Keyed by row and stored value, so a reload shows what the server holds.
        ...Object.fromEntries((mode === "approval" ? DECISION_FIELDS : mode === "home" ? ["participated"] : []).map((f) => [f, (r: Row) => <DecisionButtons key={`${str(r.id)}:${str(r[f])}`} row={r} field={f} mayWrite={mayWrite} />])),
        ...((mode === "find" || mode === "approval") && { assignedTo: (r: Row) => <AssignCell key={`${str(r.id)}:${str(r.assignedTo)}`} row={r} people={people} mayChange={mayWrite && !locked(mode, developer)(r, "assignedTo")} /> }),
      }}
    />
  );
}

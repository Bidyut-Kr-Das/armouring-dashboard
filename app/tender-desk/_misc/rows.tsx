"use client";

import { useState } from "react";
import { Check, RotateCcw, Trash2, Undo2, X } from "lucide-react";
import { ServerDataTable, type EditSpec, type ServerDataTableProps } from "@/components/table/server-data-table";
import { Button, IconButton } from "@/components/table/ui";
import type { Row } from "@/lib/tables/shared";
import { confirmDeleteAction, deleteGroupAction, deleteMappingAction, deleteSopAction, rejectDeleteAction, setIndexStatusAction } from "./actions";

type Act = (f: FormData) => Promise<void>;

/** A row button that asks once before it acts: the first click turns it into Confirm / Cancel. */
function Ask({ id, act, label, confirm, icon, fields }: { id: string; act: Act; label: string; confirm: string; icon: React.ReactNode; fields?: Record<string, string> }) {
  const [asking, setAsking] = useState(false);
  if (!asking)
    return (
      <IconButton size="sm" label={label} onClick={() => setAsking(true)}>
        {icon}
      </IconButton>
    );
  return (
    <form action={act} className="flex items-center gap-1">
      <input type="hidden" name="id" value={id} />
      {Object.entries(fields ?? {}).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <Button type="submit" size="sm" variant="primary" icon={<Check className="size-3.5" aria-hidden />}>{confirm}</Button>
      <IconButton size="sm" label="Cancel" onClick={() => setAsking(false)}>
        <X className="size-3.5" aria-hidden />
      </IconButton>
    </form>
  );
}

const trash = <Trash2 className="size-3.5" aria-hidden />;

/** Each settings table's row buttons (the source's RowActions / RestoreButton / ConfirmButton). */
const ACTIONS: Record<string, (row: Row) => React.ReactNode> = {
  sop: (r) => <Ask id={String(r.id)} act={deleteSopAction} label={`Remove ${r.columnName}`} confirm="Remove" icon={trash} />,
  mappings: (r) => <Ask id={String(r.id)} act={deleteMappingAction} label={`Remove header ${r.excelHeader}`} confirm="Remove" icon={trash} />,
  groups: (r) => <Ask id={String(r.id)} act={deleteGroupAction} label={`Remove ${r.label}`} confirm="Remove" icon={trash} />,
  indices: (r) =>
    r.status === "Deleted" ? (
      <Ask id={String(r.id)} act={setIndexStatusAction} fields={{ status: "active" }} label={`Restore ${r.columnName}`} confirm="Restore" icon={<RotateCcw className="size-3.5" aria-hidden />} />
    ) : (
      <Ask id={String(r.id)} act={setIndexStatusAction} fields={{ status: "deleted" }} label={`Remove ${r.columnName}`} confirm="Remove" icon={trash} />
    ),
  "delete-requests": (r) => (
    <span className="flex items-center gap-0.5">
      <Ask id={String(r.id)} act={confirmDeleteAction} label="Delete permanently" confirm="Delete for good" icon={trash} />
      <Ask id={String(r.id)} act={rejectDeleteAction} label="Reject request, keep the tender" confirm="Keep tender" icon={<Undo2 className="size-3.5" aria-hidden />} />
    </span>
  ),
};

/** The shared table with a settings tab's row buttons; `actions` only for those who may use them. */
export function ActionsTable({ props, edit, actions }: { props: ServerDataTableProps; edit?: EditSpec; actions?: keyof typeof ACTIONS }) {
  const cell = actions ? ACTIONS[actions] : undefined;
  return <ServerDataTable {...props} edit={edit} rowActions={cell && { header: "", width: 190, cell }} />;
}

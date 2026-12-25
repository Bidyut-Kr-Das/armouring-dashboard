"use client";

import { useState, type ComponentProps } from "react";
import { ChartNoAxesColumn } from "lucide-react";
import { DataTable } from "@/components/table/data-table";
import type { DataTableColumn, SortState } from "@/components/table/types";
import { Accordion } from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { Stat, Stats } from "@/components/ui/stat";
import type { Tone } from "@/lib/tables/shared";
import { ROWS, type DemoRow } from "./_data";

/** `status`: the row status this figure filters the table on. */
export type Figure = Pick<ComponentProps<typeof Stat>, "label" | "value" | "unit" | "note" | "tone"> & { status?: string };

const TONE: Record<string, Tone> = { Open: "accent", Late: "critical", Waiting: "warning", Done: "good" };
const COLUMNS: DataTableColumn<DemoRow>[] = [
  { id: "no", header: "Order", width: 120, frozen: true },
  { id: "party", header: "Customer", width: 240 },
  { id: "item", header: "Item", width: 260 },
  { id: "qty", header: "Km", width: 110, align: "right", text: (r) => r.qty.toFixed(1) },
  { id: "due", header: "Due", width: 140 },
  { id: "status", header: "Status", width: 140, cell: (r) => <Badge tone={TONE[r.status]}>{r.status}</Badge> },
];

/** The shared table on made-up rows held in the page: sort and paging work, the column filters need the server and are left out. */
export function DemoTable({ status = null, onClear, only }: { status?: string | null; onClear?: () => void; only?: number }) {
  const [sort, setSort] = useState<SortState | null>(null);
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(50);
  const [hidden, setHidden] = useState<Record<string, boolean>>({});
  const rows = ROWS.slice(0, only).filter((r) => !status || r.status === status);
  if (sort) {
    const key = sort.column as keyof DemoRow;
    rows.sort((a, b) => (a[key] < b[key] ? -1 : a[key] > b[key] ? 1 : 0) * (sort.direction === "asc" ? 1 : -1));
  }
  const at = Math.min(page, Math.max(1, Math.ceil(rows.length / size)));
  return (
    <DataTable<DemoRow>
      caption="Sample orders"
      noun="orders"
      columns={COLUMNS}
      rows={rows.slice((at - 1) * size, at * size)}
      getRowId={(r) => r.no}
      total={rows.length}
      page={at}
      pageSize={size}
      pageSizeOptions={[25, 50, 100]}
      onPageChange={setPage}
      onPageSizeChange={setSize}
      sort={sort}
      onSortChange={setSort}
      filters={status ? { status: { select: [status] } } : {}}
      onFilterChange={() => onClear?.()}
      onResetFilters={() => onClear?.()}
      columnVisibility={hidden}
      onColumnVisibilityChange={setHidden}
    />
  );
}

/** Figures and their table: a click on a figure filters the table. With `more`, the rest are in an accordion under the first row. */
export function FiguresAndTable({ items, more }: { items: Figure[]; more?: Figure[] }) {
  const [status, setStatus] = useState<string | null>(null);
  return (
    <>
      <Stats>
        {items.map(({ status: s, ...f }) => <Stat key={f.label} {...f} on={!!s && s === status} onPick={s ? () => setStatus(s === status ? null : s) : undefined} />)}
      </Stats>
      {more && (
        <Accordion icon={<ChartNoAxesColumn className="size-4" aria-hidden />} title={`${more.length} more figures`}>
          <Stats>{more.map((f) => <Stat key={f.label} {...f} />)}</Stats>
        </Accordion>
      )}
      <DemoTable status={status} onClear={() => setStatus(null)} />
    </>
  );
}

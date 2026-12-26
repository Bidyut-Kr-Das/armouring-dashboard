"use client";

import { Fragment, memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { AlertTriangle, ArrowDown, ArrowUp, ChevronDown, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Columns3, ListFilter, SearchX, X } from "lucide-react";
import { ColumnFilterPanel, summarizeFilter } from "./column-filter";
import { Button, CheckMark, Clamp, cn, Dash, EmptyState, FIELD, IconButton, Input, Popover, Spinner } from "./ui";
import { isFilterActive, type DataTableColumn, type DataTableProps } from "./types";

// Tender's v2 data table (components/v2/data-table/data-table.tsx), ported. Presentational: the page (or
// ServerDataTable) owns paging, sort and filters. Kept: sort, per-column filter panels, chips + reset, column
// picker, resizing, pinned columns, virtualised rows, pagination, loading/error/empty. No top search box (user, 15-Dec-26: it costs ~10× a column filter); search is in each column's filter.
// The filter formula is ./formula.tsx. Dropped: saved filters, the assistant hook, stacked columns and row groups.

const DEFAULT_WIDTH = 180;
const MIN_WIDTH = 50;
/** A header row (h-10) with its border: the second one sticks under it (px). */
const GROUP_ROW_HEIGHT = 41;
const PHONE_WIDTH = 640;
// 0.6: the tender desk pins four columns (docket, type, tender no, deadline: ~700 px), which must hold on a 1536 px window (user, 23-Dec-26).
const MAX_FROZEN_SHARE = 0.6;

interface Placed<Row> {
  column: DataTableColumn<Row>;
  left: number | null;
  isLastFrozen: boolean;
}

const pinnedShadow = "group-data-[sx=true]/dt:shadow-[6px_0_8px_-6px_rgb(0_0_0/0.18)]";

/* --------------------------------- Header ---------------------------------- */

/** The table's least height: its header and two rows. Low, so that the page itself does not scroll (user, 16-Dec-26). */
const MIN_HEIGHT = 160;

function HeaderCellInner<Row>({
  column,
  width,
  left,
  isLastFrozen,
  sortDirection,
  onSort,
  onPick,
  onResize,
  top,
  rowSpan,
  closedGroup,
  onToggleGroup,
  rangeStates,
  ...panel
}: {
  column: DataTableColumn<Row>;
  width: number;
  left: number | null;
  isLastFrozen: boolean;
  sortDirection: "asc" | "desc" | null;
  onSort: (columnId: string) => void;
  onPick: (columnId: string, direction: "asc" | "desc") => void;
  onResize: (columnId: string, width: number) => void;
  top: number;
  rowSpan?: number;
  /** This column stands for its closed group. */
  closedGroup: boolean;
  onToggleGroup: (group: string) => void;
} & Pick<DataTableProps<Row>, "onFilterChange" | "getFilterOptions" | "onFilterOpen" | "onFilterSearch" | "onFilterMore"> & {
    state: DataTableProps<Row>["filters"][string] | undefined;
    /** The filter state of `column.rangeOf`, a date shown in this column (e.g. the enquiry date under the docket). */
    rangeState?: DataTableProps<Row>["filters"][string] | undefined;
    /** Every filter, for a column with `ranges`. */
    rangeStates?: DataTableProps<Row>["filters"];
  }) {
  const sortable = column.sortable !== false;
  const hasFilter = !!column.search || !!column.filter || sortable;
  const active = isFilterActive(panel.state) || isFilterActive(panel.rangeState) || !!column.ranges?.some((r) => isFilterActive(rangeStates?.[r.key]));

  // Pointer capture keeps the drag alive when the cursor leaves the handle.
  const onHandleDown = (e: React.PointerEvent<HTMLSpanElement>) => {
    e.preventDefault();
    const handle = e.currentTarget;
    handle.setPointerCapture(e.pointerId);
    const startX = e.clientX;
    let frame = 0;
    const move = (ev: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => onResize(column.id, Math.max(MIN_WIDTH, width + ev.clientX - startX)));
    };
    const up = () => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", up);
      handle.removeEventListener("pointercancel", up);
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", up);
    handle.addEventListener("pointercancel", up);
  };

  return (
    <th
      scope="col"
      aria-sort={sortDirection === "asc" ? "ascending" : sortDirection === "desc" ? "descending" : undefined}
      rowSpan={rowSpan}
      style={{ top, left: left ?? undefined }}
      className={cn("sticky border-b border-r border-white/25 bg-accent p-0 text-left align-middle font-medium text-on-accent", left != null ? "z-(--z-header-pinned)" : "z-(--z-header)", isLastFrozen && pinnedShadow)}
    >
      <div className={cn("flex h-10 items-center gap-0.5 pl-3 pr-1.5", column.align === "right" && "flex-row-reverse pl-1.5 pr-3")}>
        {closedGroup && <GroupToggle group={column.group!} open={false} onToggle={onToggleGroup} />}
        <button
          type="button"
          disabled={!sortable}
          onClick={() => onSort(column.id)}
          className={cn("flex min-w-0 flex-1 items-center gap-1 text-xs font-semibold text-on-accent disabled:cursor-default", column.align === "right" ? "flex-row-reverse text-right" : "text-left")}
        >
          <span className="truncate" title={column.header}>
            {column.header}
          </span>
          {sortDirection === "asc" && <ArrowUp className="size-3 shrink-0" aria-hidden />}
          {sortDirection === "desc" && <ArrowDown className="size-3 shrink-0" aria-hidden />}
        </button>
        {hasFilter && (
          <Popover
            label={`Filter ${column.header}`}
            trigger={{
              content: <ListFilter className="size-3.5" />,
              // cn only joins: the active and idle colours must not both be given.
              className: cn("press relative inline-flex size-6 shrink-0 items-center justify-center rounded-md", active ? "bg-surface text-accent" : "text-on-accent/80 not-disabled:hover:bg-white/15"),
            }}
          >
            <ColumnFilterPanel column={column} sortDirection={sortDirection} onSort={onPick} rangeStates={rangeStates} {...panel} />
          </Popover>
        )}
      </div>
      <span
        role="separator"
        aria-orientation="vertical"
        onPointerDown={onHandleDown}
        className="absolute inset-y-0 -right-1 z-10 w-2 cursor-col-resize touch-none after:absolute after:inset-y-2.5 after:right-1/2 after:w-px after:bg-white/40 hover:after:inset-y-1 hover:after:w-0.5 hover:after:bg-white"
      />
    </th>
  );
}

/** The arrow of a column group, as the one that opens a docket's lines. */
function GroupToggle({ group, open, onToggle }: { group: string; open: boolean; onToggle: (group: string) => void }) {
  const label = `${open ? "Close" : "Open"} the ${group} columns`;
  return (
    <button type="button" aria-expanded={open} aria-label={label} title={label} onClick={() => onToggle(group)} className="press -ml-1 inline-flex size-6 shrink-0 items-center justify-center rounded-sm text-on-accent hover:bg-white/15">
      {open ? <ChevronDown className="size-4" aria-hidden /> : <ChevronRight className="size-4" aria-hidden />}
    </button>
  );
}

// Memoised: the table re-renders on every state change and on each step of a column drag.
const HeaderCell = memo(HeaderCellInner) as typeof HeaderCellInner;

/* ---------------------------------- Rows ----------------------------------- */

type Expand<Row> = { render?: (row: Row) => ReactNode; label?: string; children?: (row: Row) => Promise<Row[]>; open: boolean; toggle: () => void };

/** An opened row's own lines, drawn as rows in the same columns (user, 15-Dec-26). Loaded when the row opens. */
function ChildRows<Row>({ row, placed, load }: { row: Row; placed: Placed<Row>[]; load: (row: Row) => Promise<Row[]> }) {
  const [lines, setLines] = useState<Row[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    load(row).then((r) => live && setLines(r), () => live && setFailed(true));
    return () => { live = false; };
  }, [row, load]);
  if (failed || !lines || lines.length === 0)
    return (
      <tr>
        <td colSpan={placed.length + 1} className="border-b bg-(--row-hover-bg) px-3 py-1.5 pl-9 text-label text-ink-2">
          {failed ? "Could not load the lines." : !lines ? "Loading lines" : "No lines yet."}
        </td>
      </tr>
    );
  return (
    <>
      {lines.map((line, n) => (
        <tr key={n} className="group/child">
          {placed.map(({ column, left, isLastFrozen }, i) => (
            <td
              key={column.id}
              style={left != null ? { left } : undefined}
              className={cn(
                "h-px border-b border-r bg-(--row-hover-bg) px-3 py-1.5 align-top text-label",
                column.align === "right" && "text-right tabular-nums",
                left != null && "sticky z-(--z-pinned)",
                isLastFrozen && pinnedShadow,
                i === 0 && "pl-9",
              )}
            >
              {cellContent(column, line)}
            </td>
          ))}
          <td aria-hidden className="border-b bg-(--row-hover-bg)" />
        </tr>
      ))}
    </>
  );
}

function RowInner<Row>({ row, rowKey, placed, index, measure, onRowClick, expand, focused, onFocus }: { row: Row; rowKey: string; placed: Placed<Row>[]; index: number; measure: (el: Element | null) => void; onRowClick?: (row: Row) => void; expand?: Expand<Row>; focused: boolean; onFocus: (key: string, letGo: boolean) => void }) {
  return (
    <Fragment>
      {/* --row-tint: a page's own highlight colour (Enquiries), also kept on a row while it is open */}
      <tr
        ref={measure}
        data-index={index}
        data-focus={focused || undefined}
        className={cn("group/row", onRowClick && "cursor-pointer")}
        onClick={(e) => {
          const plain = !(e.target as HTMLElement).closest("a,button,input,select,textarea,label");
          // Focus (user, 23-Dec-26): a click keeps the hover highlight on the row. A second click on its plain part lets it
          // go; a click on a link, button or field inside, or one that ends a text selection, never does.
          onFocus(rowKey, plain && !window.getSelection()?.toString());
          // A click on the row opens it; links, buttons and fields inside keep their own click.
          if (plain) onRowClick?.(row);
        }}
      >
        {placed.map(({ column, left, isLastFrozen }, i) => (
          <td
            key={column.id}
            style={left != null ? { left } : undefined}
            className={cn(
              "h-px border-b border-r px-3 py-2 align-top group-hover/row:bg-(--row-hover-bg) group-data-[focus=true]/row:bg-(--row-hover-bg)",
              expand?.open ? "bg-(--row-tint,var(--surface))" : "bg-surface",
              column.align === "right" && "text-right tabular-nums",
              left != null && "sticky z-(--z-pinned)",
              isLastFrozen && pinnedShadow,
            )}
          >
            {i === 0 && expand ? (
              <div className="flex items-start gap-1">
                <button
                  type="button"
                  aria-expanded={expand.open}
                  aria-label={`${expand.open ? "Hide" : "Show"} ${expand.label ?? "details"}`}
                  onClick={expand.toggle}
                  className="press -ml-1 inline-flex size-5 shrink-0 items-center justify-center rounded-sm text-ink-2 hover:bg-(--row-hover-bg) hover:text-ink"
                >
                  {expand.open ? <ChevronDown className="size-3.5" aria-hidden /> : <ChevronRight className="size-3.5" aria-hidden />}
                </button>
                <div className="min-w-0 flex-1">{cellContent(column, row)}</div>
              </div>
            ) : (
              cellContent(column, row)
            )}
          </td>
        ))}
        <td aria-hidden className={cn("border-b group-hover/row:bg-(--row-hover-bg) group-data-[focus=true]/row:bg-(--row-hover-bg)", expand?.open ? "bg-(--row-tint,var(--surface))" : "bg-surface")} />
      </tr>
      {expand?.open && expand.children && <ChildRows row={row} placed={placed} load={expand.children} />}
      {expand?.open && expand.render && (
        <tr>
          <td colSpan={placed.length + 1} className="border-b bg-(--row-hover-bg) px-3 py-2">
            {expand.render(row)}
          </td>
        </tr>
      )}
    </Fragment>
  );
}

const RowView = memo(RowInner) as typeof RowInner;

function cellContent<Row>(column: DataTableColumn<Row>, row: Row) {
  // Custom cells (forms, lists, badges) keep the same 3-line row cap as text; more scrolls inside the cell.
  // A wrap column always takes the three lines, filled or not, so every row of its table has one height (user, 16-Dec-26).
  const box = (c: ReactNode) => <Clamp fixed={column.wrap}>{c}</Clamp>;
  if (column.cell) return box(column.cell(row));
  const text = column.text ? column.text(row) : String((row as Record<string, unknown>)[column.id] ?? "");
  return text ? box(text) : column.wrap ? box(<Dash />) : <Dash />;
}

/** Owns the virtualizer, so a scroll re-renders the rows only. */
function BodyInner<Row>({ rows, getRowId, scrollRef, placed, loading, onRowClick, expand }: { rows: Row[]; getRowId: DataTableProps<Row>["getRowId"]; scrollRef: RefObject<HTMLDivElement | null>; placed: Placed<Row>[]; loading: boolean; onRowClick?: (row: Row) => void; expand?: DataTableProps<Row>["expand"] }) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  // The row kept highlighted by a click; one at a time, and it stays through a reload of the rows.
  const [focus, setFocus] = useState<string | null>(null);
  const focusRow = useCallback((key: string, letGo: boolean) => setFocus((f) => (letGo && f === key ? null : key)), []);
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 41,
    overscan: 8,
    // The server render has no scroll box to measure: draw the first rows as if the box were 800 px tall.
    initialRect: { width: 1200, height: 800 },
    getItemKey: (i) => getRowId(rows[i], i),
  });
  const items = virtualizer.getVirtualItems();
  const padTop = items.length ? items[0].start : 0;
  const padBottom = items.length ? virtualizer.getTotalSize() - items[items.length - 1].end : 0;
  return (
    <tbody className={cn("transition-opacity duration-(--dur-pop)", loading && "opacity-60")}>
      {padTop > 0 && (
        <tr aria-hidden>
          <td colSpan={placed.length + 1} style={{ height: padTop }} />
        </tr>
      )}
      {items.map((item) => (
        <RowView
          key={item.key}
          row={rows[item.index]}
          rowKey={String(item.key)}
          index={item.index}
          placed={placed}
          measure={virtualizer.measureElement}
          onRowClick={onRowClick}
          focused={focus === String(item.key)}
          onFocus={focusRow}
          expand={
            expand && {
              render: expand.render,
              children: expand.children,
              label: expand.label,
              open: !!open[String(item.key)],
              toggle: () => setOpen((o) => ({ ...o, [String(item.key)]: !o[String(item.key)] })),
            }
          }
        />
      ))}
      {padBottom > 0 && (
        <tr aria-hidden>
          <td colSpan={placed.length + 1} style={{ height: padBottom }} />
        </tr>
      )}
    </tbody>
  );
}

const Body = memo(BodyInner) as typeof BodyInner;

/** A card's lines on a phone: each line a small card of its filled fields. */
function CardChildren<Row>({ row, columns, load }: { row: Row; columns: DataTableColumn<Row>[]; load: (row: Row) => Promise<Row[]> }) {
  const [lines, setLines] = useState<Row[] | null>(null);
  useEffect(() => {
    let live = true;
    load(row).then((r) => live && setLines(r), () => live && setLines([]));
    return () => { live = false; };
  }, [row, load]);
  if (!lines) return <p className="border-t px-3 py-2 text-xs text-ink-2">Loading lines</p>;
  return (
    <div className="grid gap-1.5 border-t bg-(--row-hover-bg) p-2">
      {lines.map((line, n) => (
        <div key={n} className="grid gap-1 rounded-md bg-surface px-2 py-1.5">
          {columns.filter((c) => (c.text ? c.text(line) : (line as Record<string, unknown>)[c.id]) != null && String(c.text ? c.text(line) : (line as Record<string, unknown>)[c.id]) !== "").map((c) => (
            <div key={c.id} className="grid grid-cols-[minmax(6rem,40%)_1fr] gap-2 text-label">
              <span className="text-ink-2">{c.header}</span>
              <div className="min-w-0">{cellContent(c, line)}</div>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

/** Phones (user, 15-Dec-26): each row is a card of label and value lines, the nested part under it; no sideways scroll. */
function CardList<Row>({ rows, getRowId, columns, loading, onRowClick, expand }: { rows: Row[]; getRowId: DataTableProps<Row>["getRowId"]; columns: DataTableColumn<Row>[]; loading: boolean; onRowClick?: (row: Row) => void; expand?: DataTableProps<Row>["expand"] }) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  return (
    <ul className={cn("grid gap-2 p-2 transition-opacity duration-(--dur-pop)", loading && "opacity-60")}>
      {rows.map((row, i) => {
        const key = String(getRowId(row, i));
        const isOpen = !!open[key];
        return (
          <li key={key} className="rounded-lg border bg-surface">
            <div
              className={cn("grid gap-1 px-3 py-2", onRowClick && "cursor-pointer")}
              onClick={onRowClick && ((e) => !(e.target as HTMLElement).closest("a,button,input,select,textarea,label") && onRowClick(row))}
            >
              {columns.map((column) => (
                <div key={column.id} className="grid grid-cols-[minmax(6rem,40%)_1fr] items-start gap-2 text-md">
                  <span className="text-xs text-ink-2">{column.header}</span>
                  <div className={cn("min-w-0", column.align === "right" && "tabular-nums")}>{cellContent(column, row)}</div>
                </div>
              ))}
            </div>
            {expand && (
              <>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpen((o) => ({ ...o, [key]: !o[key] }))}
                  className="press flex w-full items-center gap-1 border-t px-3 py-1.5 text-xs text-ink-2 hover:bg-hover"
                >
                  {isOpen ? <ChevronDown className="size-3.5" aria-hidden /> : <ChevronRight className="size-3.5" aria-hidden />}
                  {isOpen ? "Hide" : "Show"} {expand.label ?? "details"}
                </button>
                {isOpen && expand.children && <CardChildren row={row} columns={columns} load={expand.children} />}
                {isOpen && expand.render && <div className="border-t bg-(--row-hover-bg) px-3 py-2">{expand.render(row)}</div>}
              </>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/* ------------------------------- Pagination -------------------------------- */

function pageWindow(page: number, pageCount: number): number[] {
  const start = Math.max(1, Math.min(page - 2, pageCount - 4));
  const end = Math.min(pageCount, start + 4);
  return Array.from({ length: end - start + 1 }, (_, i) => start + i);
}

const fmt = (n: number) => n.toLocaleString("en-IN");

function Pagination({ total, page, pageSize, pageSizeOptions, onPageChange, onPageSizeChange, noun, loading }: Pick<DataTableProps<unknown>, "total" | "page" | "pageSize" | "pageSizeOptions" | "onPageChange" | "onPageSizeChange"> & { noun: string; loading: boolean }) {
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  return (
    <footer className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-t px-4 py-2 text-xs text-ink-2">
      <span className="flex items-center gap-2 tabular-nums" aria-live="polite">
        {fmt(from)}–{fmt(to)} of {fmt(total)} {noun}
        {loading && <Spinner className="size-3" />}
      </span>
      <label className="flex items-center gap-1.5 whitespace-nowrap">
        <span>Rows per page</span>
        <select className={cn(FIELD, "h-7 w-18 px-1.5 text-xs")} value={pageSize} onChange={(e) => onPageSizeChange(Number(e.target.value))}>
          {pageSizeOptions.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </label>
      <nav aria-label="Pagination" className="ml-auto flex items-center gap-0.5">
        <IconButton size="sm" label="First page" disabled={page <= 1} onClick={() => onPageChange(1)}>
          <ChevronsLeft className="size-3.5" />
        </IconButton>
        <IconButton size="sm" label="Previous page" disabled={page <= 1} onClick={() => onPageChange(page - 1)}>
          <ChevronLeft className="size-3.5" />
        </IconButton>
        {pageWindow(page, pageCount).map((p) => (
          <button
            key={p}
            type="button"
            aria-current={p === page ? "page" : undefined}
            onClick={() => onPageChange(p)}
            className={cn("press h-6 min-w-6 rounded-md px-1.5 tabular-nums", p === page ? "bg-accent-soft font-medium text-accent-ink" : "not-disabled:hover:bg-hover")}
          >
            {p}
          </button>
        ))}
        <IconButton size="sm" label="Next page" disabled={page >= pageCount} onClick={() => onPageChange(page + 1)}>
          <ChevronRight className="size-3.5" />
        </IconButton>
        <IconButton size="sm" label="Last page" disabled={page >= pageCount} onClick={() => onPageChange(pageCount)}>
          <ChevronsRight className="size-3.5" />
        </IconButton>
      </nav>
    </footer>
  );
}

/* ------------------------------- Toolbar bits ------------------------------- */

function Chip({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <span className="inline-flex h-6 max-w-80 items-center gap-1 rounded-md bg-accent-soft pl-2 pr-1 text-xs text-accent-ink transition-[scale,opacity] duration-(--dur-pop) ease-out starting:scale-95 starting:opacity-0">
      <span className="truncate" title={label}>
        {label}
      </span>
      <button type="button" aria-label={`Remove filter: ${label}`} onClick={onRemove} className="press not-disabled:hover:bg-hover flex size-4 shrink-0 items-center justify-center rounded">
        <X className="size-3" />
      </button>
    </span>
  );
}

function ColumnPicker<Row>({ columns, columnVisibility, onColumnVisibilityChange }: Pick<DataTableProps<Row>, "columns" | "columnVisibility" | "onColumnVisibilityChange">) {
  const [query, setQuery] = useState("");
  const shownCount = columns.filter((c) => columnVisibility[c.id] !== false).length;
  const q = query.trim().toLowerCase();
  return (
    <Popover
      label="Columns"
      align="end"
      className="w-64 p-1"
      trigger={{
        content: (
          <>
            <Columns3 className="size-3.5" />
            Columns
            <span className="tabular-nums text-ink-3">
              {shownCount}/{columns.length}
            </span>
          </>
        ),
        className: "press inline-flex h-8 shrink-0 select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-surface px-3 text-md font-medium text-ink edge not-disabled:hover:bg-hover",
      }}
    >
      <div className="p-1 pb-1.5">
        <Input aria-label="Search columns" placeholder="Search columns" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      {columns
        .filter((c) => !q || c.header.toLowerCase().includes(q))
        .map((c) => {
          const shown = columnVisibility[c.id] !== false;
          return (
            <button
              key={c.id}
              type="button"
              role="menuitemcheckbox"
              aria-checked={shown}
              onClick={() => {
                // At least one column stays.
                if (shown && shownCount <= 1) return;
                const vis = { ...columnVisibility };
                if (shown) vis[c.id] = false;
                else delete vis[c.id];
                onColumnVisibilityChange(vis);
              }}
              className="flex w-full cursor-default select-none items-center gap-2 rounded-md px-2 py-1.5 text-left text-md text-ink hover:bg-hover"
            >
              <CheckMark checked={shown} />
              <span className="min-w-0 flex-1 truncate">{c.header}</span>
            </button>
          );
        })}
    </Popover>
  );
}

/* ---------------------------------- Table ---------------------------------- */

export function DataTable<Row>({
  columns,
  rows,
  getRowId,
  total,
  page,
  pageSize,
  pageSizeOptions,
  onPageChange,
  onPageSizeChange,
  sort,
  onSortChange,
  filters,
  onFilterChange,
  onResetFilters,
  getFilterOptions,
  onFilterOpen,
  onFilterSearch,
  onFilterMore,
  columnVisibility,
  onColumnVisibilityChange,
  loading = false,
  error = null,
  onRetry,
  actions,
  noun = "rows",
  caption,
  onRowClick,
  expand,
}: DataTableProps<Row>) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [widths, setWidths] = useState<Record<string, number>>({});
  const [scrolledX, setScrolledX] = useState(false);

  const [viewportWidth, setViewportWidth] = useState(0);
  const phone = viewportWidth > 0 && viewportWidth < PHONE_WIDTH;

  // A phone's cards have no header to open a group from, so all its columns show there.
  // A closed group is its first column under the group's name; open, its columns stand below the group's name in a second header row
  // (user, 16-Dec-26: a dropdown like the docket number's).
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const toggleGroup = useCallback((group: string) => setOpenGroups((o) => ({ ...o, [group]: !o[group] })), []);
  const listed = useMemo(
    () => columns.flatMap((c, i) => (!c.group || phone || openGroups[c.group] ? [c] : columns[i - 1]?.group === c.group ? [] : [{ ...c, header: c.group }])),
    [columns, openGroups, phone],
  );
  const visible = useMemo(() => {
    const shown = listed.filter((c) => columnVisibility[c.id] !== false);
    return [...shown.filter((c) => c.frozen), ...shown.filter((c) => !c.frozen)];
  }, [listed, columnVisibility]);

  const baseWidthOf = useCallback((c: DataTableColumn<Row>) => widths[c.id] ?? c.width ?? DEFAULT_WIDTH, [widths]);

  // Pinned columns may take at most this share of the viewport; past it the rest scroll, so there is always room.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setViewportWidth(Math.round(entry.contentRect.width)));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Fit to the screen is vertical only (user, 16-Dec-26): columns keep their width and the table scrolls sideways; phones get cards (CardList).
  const widthOf = baseWidthOf;

  // The rows scroll inside the table and the page itself does not (user, 14-Dec-26): the table fills the rest of the page, down to
  // where the window ends less what the page shows below it, short lists included; never under MIN_HEIGHT (user, 15-Dec-26).
  // Measured before the first paint, so the table is not first seen short and then jumping to its size.
  const [fitHeight, setFitHeight] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    // In a side window (components/ui/sheet.tsx) the room is the window's own body, not the page behind it; beside another block (data-fit-pane), its own column.
    const sheet = el.closest("[data-sheet-body]");
    const main = el.closest("[data-fit-pane]") ?? sheet ?? el.closest("main");
    const fit = () => {
      const box = el.getBoundingClientRect();
      // What really comes under the rows (footer, later blocks, padding): not main's own bottom, which flex-1 stretches to the window.
      // offsetParent is null for a closed or fixed side window: it takes no room, and measured as 0 it made the table grow without end.
      const inFlow = ([...(main?.children ?? [])] as HTMLElement[]).filter((c) => c.offsetParent);
      const last = Math.max(box.bottom, ...inFlow.map((c) => c.getBoundingClientRect().bottom + parseFloat(getComputedStyle(c).marginBottom)));
      const below = main ? last - box.bottom + parseFloat(getComputedStyle(main).paddingBottom) : 24;
      const room = Math.floor(window.innerHeight - (box.top + (sheet?.scrollTop ?? window.scrollY)) - below);
      setFitHeight(Math.max(room, MIN_HEIGHT));
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(main ?? document.body);
    for (const c of main?.children ?? []) observer.observe(c); // the body of a side window, and a page once filled, keep their size: only their blocks tell of a change (a form closed above the table)
    window.addEventListener("resize", fit);
    return () => (observer.disconnect(), window.removeEventListener("resize", fit));
  }, []);

  const pinnedWidths = visible
    .filter((c) => c.frozen)
    .map(widthOf)
    .join(" ");
  const placed = useMemo(() => {
    const budget = viewportWidth ? viewportWidth * MAX_FROZEN_SHARE : Infinity;
    let left = 0;
    let full = false;
    const out = visible.map((column): Placed<Row> => {
      const pinned = !!column.frozen && !full && (left === 0 || left + widthOf(column) <= budget);
      if (column.frozen && !pinned) full = true;
      const at = pinned ? left : null;
      if (pinned) left += widthOf(column);
      return { column, left: at, isLastFrozen: false };
    });
    const lastFrozen = out.findLastIndex((p) => p.left != null);
    if (lastFrozen >= 0) out[lastFrozen].isLastFrozen = true;
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, pinnedWidths, viewportWidth]);

  const tableWidth = visible.reduce((sum, c) => sum + widthOf(c), 0);

  // A new page starts at its top.
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [page, pageSize]);

  const handleSort = useCallback((id: string) => onSortChange({ column: id, direction: sort?.column === id && sort.direction === "desc" ? "asc" : "desc" }), [sort, onSortChange]);
  const handlePick = useCallback((id: string, direction: "asc" | "desc") => onSortChange({ column: id, direction }), [onSortChange]);
  const handleResize = useCallback((id: string, width: number) => setWidths((prev) => ({ ...prev, [id]: width })), []);

  const withRanges = columns.flatMap((c) => [c, ...(c.ranges ?? []).map((r): DataTableColumn<Row> => ({ id: r.key, header: r.label, filter: { type: "numberRange" } }))]);
  const chips = withRanges.flatMap((c) =>
    isFilterActive(filters[c.id])
      ? [
          {
            key: c.id,
            label: `${c.header}: ${summarizeFilter(c, filters[c.id])}`,
            onRemove: () => Object.keys(filters[c.id]).forEach((type) => onFilterChange(c.id, type as keyof (typeof filters)[string], undefined)),
          },
        ]
      : [],
  );
  const filtered = chips.length > 0;
  // A short list shows only its rows (user, 10-Dec-26): column picker and paging appear once it outgrows a page.
  const compact = !filtered && page === 1 && total <= Math.min(pageSize, 10) && !error;

  const isOpen = (p: Placed<Row>) => !!p.column.group && !!openGroups[p.column.group];
  const anyOpen = placed.some(isOpen);
  const headerCell = ({ column, left, isLastFrozen }: Placed<Row>, top: number, rowSpan?: number) => (
    <HeaderCell
      key={column.id}
      column={column}
      width={widthOf(column)}
      left={left}
      top={top}
      rowSpan={rowSpan}
      isLastFrozen={isLastFrozen}
      sortDirection={sort?.column === column.id ? sort.direction : null}
      onSort={handleSort}
      onPick={handlePick}
      onResize={handleResize}
      closedGroup={!!column.group && !openGroups[column.group]}
      onToggleGroup={toggleGroup}
      state={filters[column.id]}
      rangeState={column.rangeOf ? filters[column.rangeOf.id] : undefined}
      rangeStates={column.ranges && filters}
      onFilterChange={onFilterChange}
      getFilterOptions={getFilterOptions}
      onFilterOpen={onFilterOpen}
      onFilterSearch={onFilterSearch}
      onFilterMore={onFilterMore}
    />
  );

  return (
    <section className="card flex min-h-0 flex-col overflow-hidden rounded-xl bg-surface">
      <div className={cn("flex shrink-0 flex-wrap items-start gap-3 border-b px-3 py-2", compact && !actions && "hidden")}>
        <div className="flex min-h-8 min-w-0 flex-1 flex-wrap items-center gap-1.5">
          {chips.map((chip) => (
            <Chip key={chip.key} label={chip.label} onRemove={chip.onRemove} />
          ))}
          {filtered && (
            <Button size="sm" variant="ghost" onClick={onResetFilters}>
              Reset filters
            </Button>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {actions}
          <ColumnPicker columns={listed} columnVisibility={columnVisibility} onColumnVisibilityChange={onColumnVisibilityChange} />
        </div>
      </div>

      <div className="relative min-h-0">
        {loading && (
          <div role="progressbar" aria-label={`Loading ${noun}`} className="pointer-events-none absolute inset-x-0 top-0 z-(--z-progress) h-0.5 overflow-hidden">
            <div className="h-full w-2/5 animate-progress bg-accent motion-reduce:w-full motion-reduce:animate-none motion-reduce:opacity-50" />
          </div>
        )}
        <div
          ref={scrollRef}
          data-sx={scrolledX}
          onScroll={(e) => {
            const next = e.currentTarget.scrollLeft > 0;
            if (next !== scrolledX) setScrolledX(next);
          }}
          style={{ height: fitHeight ?? `max(${MIN_HEIGHT}px, 100dvh - 18rem)` /* the server cannot measure: close to the usual page */ }}
          className="group/dt overflow-auto overscroll-contain print:h-auto! print:overflow-visible"
        >
          {phone ? (
            <CardList rows={rows} getRowId={getRowId} columns={visible} loading={loading} onRowClick={onRowClick} expand={expand} />
          ) : (
          <table
            aria-busy={loading}
            style={{ width: `max(100%, ${tableWidth}px)`, ["--row-hover-bg" as string]: "var(--row-tint, color-mix(in srgb, var(--surface), var(--ink) 4%))" }}
            className="table-fixed border-separate border-spacing-0 text-md"
          >
            {caption && <caption className="sr-only">{caption}</caption>}
            <colgroup>
              {visible.map((c) => (
                <col key={c.id} style={{ width: widthOf(c) }} />
              ))}
              {/* Takes the width left over, so a narrow table still fills its card and the columns keep their sizes. */}
              <col />
            </colgroup>
            <thead>
              {/* a set height: a taller header cell over both rows then stretches the second row, and the second still sticks right under the first */}
              <tr style={anyOpen ? { height: GROUP_ROW_HEIGHT } : undefined}>
                {placed.map((p, i) => {
                  const group = p.column.group;
                  if (!isOpen(p)) return headerCell(p, 0, anyOpen ? 2 : undefined);
                  if (placed[i - 1]?.column.group === group) return null;
                  return (
                    <th key={group} scope="colgroup" colSpan={placed.filter((x) => x.column.group === group).length} className="sticky top-0 z-(--z-header) border-b border-r border-white/25 bg-accent p-0 text-left font-medium text-on-accent">
                      <div className="flex h-10 items-center gap-0.5 pl-3 text-xs font-semibold">
                        <GroupToggle group={group!} open onToggle={toggleGroup} />
                        {group}
                      </div>
                    </th>
                  );
                })}
                <th aria-hidden rowSpan={anyOpen ? 2 : undefined} className="sticky top-0 z-(--z-header) border-b bg-accent p-0" />
              </tr>
              {anyOpen && <tr>{placed.filter(isOpen).map((p) => headerCell(p, GROUP_ROW_HEIGHT))}</tr>}
            </thead>
            <Body rows={rows} getRowId={getRowId} scrollRef={scrollRef} placed={placed} loading={loading} onRowClick={onRowClick} expand={expand} />
          </table>
          )}
        </div>
        {error ? (
          <div className="grid place-items-center p-8">
            <EmptyState icon={AlertTriangle} tone="bad" title={`Could not load ${noun}`} description={error} action={onRetry && <Button onClick={onRetry}>Try again</Button>} />
          </div>
        ) : (
          rows.length === 0 &&
          !loading && (
            <div className="grid place-items-center p-8">
              <EmptyState icon={SearchX} title={filtered ? `No ${noun} match these filters` : `No ${noun}`} action={filtered && <Button onClick={onResetFilters}>Reset filters</Button>} />
            </div>
          )
        )}
      </div>

      {!compact && <Pagination total={total} page={page} pageSize={pageSize} pageSizeOptions={pageSizeOptions} onPageChange={onPageChange} onPageSizeChange={onPageSizeChange} noun={noun} loading={loading} />}
    </section>
  );
}

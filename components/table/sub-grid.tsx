"use client";

import type { ReactNode } from "react";
import { cn, Dash } from "./ui";

// The lines nested under one row of the shared table (user, 15-Dec-26): the row's own lines in clearly headed columns, styled as the
// table itself. Part of components/table so every page's nested lines look and behave the same (CLAUDE.md: one shared table).
// It scrolls sideways inside the nested part when its columns are wider than the screen; the page never does.

export interface SubGridColumn<Line> {
  id: string;
  header: string;
  /** CSS grid track, e.g. "minmax(14rem,2fr)"; default minmax(7rem,1fr). */
  width?: string;
  align?: "left" | "right";
  cell: (line: Line, index: number) => ReactNode;
}

export function SubGrid<Line>({ columns, lines, lineKey, label, below }: {
  columns: SubGridColumn<Line>[];
  lines: Line[];
  lineKey: (line: Line, index: number) => string;
  label: string;
  /** Optional full-width note under a line (e.g. why two proposals differ). */
  below?: (line: Line) => ReactNode;
}) {
  const tracks = columns.map((c) => c.width ?? "minmax(7rem,1fr)").join(" ");
  return (
    <div className="overflow-x-auto rounded-sm border bg-surface">
      <div role="table" aria-label={label} className="grid min-w-max text-label" style={{ gridTemplateColumns: tracks }}>
        <div role="row" className="contents">
          {columns.map((c) => (
            <div key={c.id} role="columnheader" className={cn("border-b bg-accent-soft px-2 py-1.5 text-xs font-semibold text-accent-ink", c.align === "right" && "text-right")}>
              {c.header}
            </div>
          ))}
        </div>
        {lines.map((line, i) => {
          const note = below?.(line);
          return (
            <div key={lineKey(line, i)} role="row" className="contents">
              {columns.map((c) => {
                const v = c.cell(line, i);
                return (
                  <div key={c.id} role="cell" className={cn("border-b px-2 py-1.5 align-top wrap-break-word", c.align === "right" && "text-right tabular-nums", note ? "border-b-0" : "")}>
                    {v === null || v === undefined || v === "" ? <Dash /> : v}
                  </div>
                );
              })}
              {note && (
                <div role="cell" className="border-b px-2 pb-1.5 text-ink-2" style={{ gridColumn: "1 / -1" }}>
                  {note}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

"use client";
import { useEffect, useState } from "react";
import { getJson, tableUrl } from "@/lib/tables/client";
import type { TableParams } from "@/lib/tables/params";
import { BLANK, type FacetOption } from "@/lib/tables/shared";

/** The table's filters always in sight above it (user, 17-Dec-26): one dropdown per column of the definition's `quick`. They cascade: each
 *  offers only what the other filters leave, with how many rows it would give. The same filters as in the column headers. */
export function QuickFilters({ table, params, columns, version, onPick }: { table: string; params: TableParams; columns: { key: string; label: string; optionLabel: (v: string) => string }[]; version: string; onPick: (key: string, value: string | null) => void }) {
  const [options, setOptions] = useState<Record<string, FacetOption[]>>({});
  const wanted = JSON.stringify([table, params.machine, params.key, params.filters, params.text, params.range, columns.map((c) => c.key), version]);
  useEffect(() => {
    const stop = new AbortController();
    for (const c of columns)
      getJson<{ options: FacetOption[] }>(tableUrl(table, { ...params, page: 1 }, { column: c.key, oq: "", offset: 0 }), stop.signal)
        .then((r) => setOptions((o) => ({ ...o, [c.key]: r.options })))
        .catch(() => undefined); // the column header's filter still works, and says what failed
    return () => stop.abort();
    // `wanted` stands for what the choices depend on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted]);
  return (
    <div className="mb-3 flex items-end gap-2 overflow-x-auto pb-1 *:shrink-0" role="group" aria-label="Filters">
      {columns.map((c) => {
        const on = params.filters[c.key] ?? [], found = (options[c.key] ?? []).filter((o) => o.count > 0 || on.includes(o.value));
        // years read from the newest; everything else keeps the most rows first
        const list = found.every((o) => o.value === BLANK || /^\d{4}$/.test(o.value)) ? [...found].sort((a, b) => (a.value === BLANK ? 1 : b.value === BLANK ? -1 : b.value.localeCompare(a.value))) : found;
        const missing = on.length === 1 && !list.some((o) => o.value === on[0]);
        return (
          <label key={c.key} className="grid min-w-36 gap-0.5 text-xs text-ink-2">
            <span>{c.label}</span>
            <select
              className={`h-8 max-w-60 rounded-sm border px-2 text-sm ${on.length ? "border-accent bg-accent-soft font-semibold text-accent-ink" : "border-line bg-surface text-ink"}`}
              value={on.length > 1 ? "\u0000many" : on.length ? `v${on[0]}` : ""}
              onChange={(e) => onPick(c.key, e.target.value === "" ? null : e.target.value.slice(1))}
            >
              <option value="">All</option>
              {on.length > 1 && <option value={"\u0000many"} disabled>{on.length} chosen</option>}
              {missing && <option value={`v${on[0]}`}>{c.optionLabel(on[0])} (0)</option>}
              {list.map((o) => <option key={o.value} value={`v${o.value}`}>{c.optionLabel(o.value)} ({o.count.toLocaleString("en-IN")})</option>)}
            </select>
          </label>
        );
      })}
    </div>
  );
}

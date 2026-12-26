"use client";

import { useId, useState } from "react";
import { Check, Copy, SquareFunction } from "lucide-react";
import type { ClientColumn } from "@/lib/tables/defs";
import { formatFormula, parseFormula, type FormulaView } from "@/lib/tables/formula";
import { Button, Popover } from "./ui";

/** The table's column filters as one formula (the tender executive dashboard's formula bar): read it, change it, copy it, paste one. */
export function FormulaButton({ columns, view, onApply }: { columns: ClientColumn[]; view: FormulaView; onApply: (view: FormulaView) => void }) {
  return (
    <Popover
      label="Filter formula"
      align="end"
      className="w-[26rem]"
      trigger={{
        content: <><SquareFunction className="size-3.5" aria-hidden />Formula</>,
        className: "press edge inline-flex h-7 shrink-0 select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-md bg-surface px-2.5 text-xs font-medium text-ink hover:bg-hover",
      }}
    >
      <FormulaBox columns={columns} view={view} onApply={onApply} />
    </Popover>
  );
}

/** Mounted each time the popover opens, so it starts from the filters in use. */
function FormulaBox({ columns, view, onApply }: { columns: ClientColumn[]; view: FormulaView; onApply: (view: FormulaView) => void }) {
  const id = useId();
  const [text, setText] = useState(() => formatFormula(view, columns));
  const [said, setSaid] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const apply = () => {
    const r = text.trim() ? parseFormula(text, columns) : { view: { filters: {}, text: {}, range: {} }, errors: [] };
    setErrors(r.errors);
    setSaid(r.errors.length ? null : "Applied");
    if (!r.errors.length) onApply(r.view); // the formula is the whole filter: it replaces what was set
  };
  const copy = () =>
    navigator.clipboard.writeText(text).then(
      () => setSaid("Copied"),
      () => setErrors(["Could not copy. Select the text and copy it."]),
    );
  return (
    <div className="grid gap-2">
      <label htmlFor={id} className="font-medium">Filter formula</label>
      <textarea
        id={id}
        value={text}
        onChange={(e) => { setText(e.target.value); setSaid(null); setErrors([]); }}
        onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); apply(); } }}
        rows={5}
        spellCheck={false}
        aria-invalid={errors.length > 0}
        aria-describedby={`${id}-help`}
        placeholder={'[Status] IN ("Open", "Closed")\nAND [Party] CONTAINS "abc"'}
        className="edge w-full rounded-md bg-surface p-2 font-mono text-xs text-ink placeholder:text-ink-2"
      />
      <p id={`${id}-help`} className="text-xs text-ink-2">IN, CONTAINS, BETWEEN, BEFORE, AFTER, &gt;=, &lt;= and =, joined by AND. TODAY and YESTERDAY work as dates. Ctrl+Enter applies.</p>
      {errors.length > 0 && <ul role="alert" className="grid gap-1 text-xs text-bad">{errors.map((e) => <li key={e}>{e}</li>)}</ul>}
      <div className="flex items-center justify-end gap-2">
        <span role="status" className="mr-auto inline-flex items-center gap-1 text-xs text-good">{said && <><Check className="size-3.5" aria-hidden />{said}</>}</span>
        <Button size="sm" icon={<Copy className="size-3.5" aria-hidden />} disabled={!text.trim()} onClick={copy}>Copy</Button>
        <Button size="sm" variant="primary" onClick={apply}>Apply</Button>
      </div>
    </div>
  );
}

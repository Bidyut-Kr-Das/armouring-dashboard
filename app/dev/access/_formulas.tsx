"use client";

import { useEffect, useState, useTransition } from "react";
import { cn } from "@/components/table/ui";
import { Button } from "@/components/ui/button";
import { Field, Select } from "@/components/ui/field";
import type { AccessSection, Grants } from "@/lib/access/pages";
import { checkFormula, formulaColumns, loadFormulas, saveFormula, type Checked, type FormulaTable } from "./formulas";

/** The rows this person sees on a page's table, as a formula (user, 26-Dec-26). Saved on its own; none = every row. */
export function RowFormulas({ id, pages, sections }: { id: string; pages: Grants; sections: AccessSection[] }) {
  const [data, setData] = useState<{ tables: FormulaTable[]; formulas: Record<string, string> } | "failed" | null>(null);
  const [page, setPage] = useState("");
  const [table, setTable] = useState("");
  const [text, setText] = useState("");
  const [columns, setColumns] = useState<string[]>([]);
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, start] = useTransition();

  useEffect(() => {
    let on = true;
    loadFormulas(id).then((d) => on && setData(d ?? "failed"), () => on && setData("failed"));
    return () => { on = false; };
  }, [id]);
  useEffect(() => {
    if (!table) return;
    let on = true;
    formulaColumns(id, table).then((c) => on && setColumns(c), () => on && setColumns([]));
    return () => { on = false; };
  }, [id, table]);

  if (data === null) return <p className="text-caption text-ink-2">Loading row formulas</p>;
  if (data === "failed") return <p role="alert" className="text-caption text-critical">Could not load the row formulas. Close and open this person again.</p>;

  const saved = data.formulas[table] ?? "";
  const open = sections.flatMap((s) => s.pages).filter((p) => pages[p.key] && data.tables.some((t) => t.pages.includes(p.key)));
  const pick = (p: string, t: string) => { setPage(p); setTable(t); setText(data.formulas[t] ?? ""); setColumns([]); setSaid(null); };
  const count = (r: Checked | { ok: true }) =>
    "all" in r ? (r.all ? `${r.shown} of ${r.all} rows shown.` : "This table has no rows to count here.") : "They see every row.";
  const run = (formula: string, save: boolean) =>
    start(async () => {
      try {
        const r = await (save ? saveFormula : checkFormula)({ id, table, formula });
        if (!r.ok) return setSaid({ ok: false, text: r.error });
        setSaid({ ok: true, text: save ? `Saved. ${count(r)}` : count(r) });
        if (!save) return;
        const formulas = { ...data.formulas };
        if (formula.trim()) formulas[table] = formula.trim();
        else delete formulas[table];
        setData({ ...data, formulas });
        setText(formula.trim());
      } catch {
        setSaid({ ok: false, text: "Could not reach the server. Try again." });
      }
    });

  return (
    <section aria-labelledby="rows-h" className="space-y-3">
      <div className="space-y-1">
        <h3 id="rows-h" className="text-label font-semibold">Rows they see</h3>
        <p className="text-caption font-normal text-ink-2">
          Every row, unless a table has a formula here. It covers that table wherever it shows, its Excel export and the assistant; the page&apos;s other tables stay open.
          On Enquiries it also closes the hidden dockets and their files.
        </p>
      </div>
      {Object.keys(data.formulas).length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {Object.keys(data.formulas).map((name) => {
            const t = data.tables.find((x) => x.name === name);
            return (
              <li key={name}>
                <button type="button" aria-pressed={name === table} onClick={() => pick(t?.pages.find((p) => pages[p]) ?? t?.pages[0] ?? "", name)}
                  className={cn("rounded-full border px-2.5 py-1 text-caption hover:bg-hover", name === table ? "border-accent bg-accent-soft text-accent-ink" : "border-line text-ink-2")}>
                  {t?.title ?? name}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Page">
          <Select className="w-full" value={page} onChange={(e) => pick(e.target.value, "")}>
            <option value="">Choose a page</option>
            {open.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
          </Select>
        </Field>
        <Field label="Table">
          <Select className="w-full" value={table} disabled={!page} onChange={(e) => pick(page, e.target.value)}>
            <option value="">Choose a table</option>
            {data.tables.filter((t) => t.pages.includes(page)).map((t) => <option key={t.name} value={t.name}>{t.title}{data.formulas[t.name] ? " (has a formula)" : ""}</option>)}
          </Select>
        </Field>
      </div>
      {table && (
        <>
          <Field label="Formula">
            <textarea value={text} rows={4} spellCheck={false} aria-invalid={said?.ok === false} placeholder={'[Status] IN ("Open", "Closed")\nAND [Party] CONTAINS "abc"'}
              onChange={(e) => { setText(e.target.value); setSaid(null); }}
              className="w-full rounded-control border border-line bg-surface p-2.5 font-mono text-caption text-ink placeholder:text-ink-2 hover:border-ink-3 aria-invalid:border-critical" />
          </Field>
          <p className="text-caption font-normal text-ink-2">Set the filters on the page itself, then copy them from the table&apos;s Formula button.</p>
          {columns.length > 0 && (
            <details className="text-caption text-ink-2">
              <summary className="cursor-pointer">Columns of this table ({columns.length})</summary>
              <p className="mt-1">{columns.map((c) => `[${c}]`).join(", ")}</p>
            </details>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Button disabled={busy || !text.trim()} onClick={() => run(text, false)}>Check</Button>
            <Button variant="primary" loading={busy} disabled={!text.trim() || text.trim() === saved} onClick={() => run(text, true)}>Save formula</Button>
            {saved && <Button variant="quiet" disabled={busy} onClick={() => run("", true)}>Remove, show every row</Button>}
          </div>
          {said && <p role={said.ok ? "status" : "alert"} className={cn("text-caption", said.ok ? "text-good" : "text-critical")}>{said.text}</p>}
        </>
      )}
    </section>
  );
}

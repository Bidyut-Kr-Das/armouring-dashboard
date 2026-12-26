// A table's column filters as text, after the tender executive dashboard's components/v2/data-table/filter-formula.ts:
//
//   [Status] IN ("Open", "Closed")
//   AND [Bid End Date] BETWEEN 2026-01-01 AND 2026-03-31
//   AND [Party] CONTAINS "abc"
//   AND [Approved] = YES
//
// TODAY / YESTERDAY stand for the day (India) the formula is applied. Every clause is checked against the table's own
// columns, and nothing is to be applied unless `errors` is empty. Pure: used by the table in the browser and, for the rows
// a person may see (lib/tables/limit.ts), on the server.
import type { ColumnDef } from "./defs.ts";
import type { TableParams } from "./params.ts";

export type FormulaColumn = Pick<ColumnDef, "key" | "label" | "kind">;
export type FormulaView = Pick<TableParams, "filters" | "text" | "range">;

export const FORMULA_MAX = 4000;
/** As the table API takes them (lib/tables/params.ts). */
const MAX_VALUES = 200, MAX_TEXT = 200;
const NUMBER = /^-?\d{1,15}(\.\d{1,6})?$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

const low = (s: string) => s.trim().toLowerCase();
/** The label when it names one column only, else the key. */
const nameOf = (c: FormulaColumn, all: readonly FormulaColumn[]) =>
  c.label.trim() && !c.label.includes("]") && all.filter((x) => low(x.label) === low(c.label)).length === 1 ? c.label : c.key;
const columnOf = (name: string, all: readonly FormulaColumn[]) => {
  const byLabel = all.filter((c) => low(c.label) === low(name));
  return byLabel.length === 1 ? byLabel[0] : all.find((c) => c.key === name.trim());
};

const q = (s: string) => JSON.stringify(s);

export function formatFormula(view: FormulaView, columns: readonly FormulaColumn[]): string {
  const out: string[] = [];
  for (const c of columns) {
    const name = `[${nameOf(c, columns)}]`;
    const values = view.filters[c.key];
    if (values?.length) out.push(c.kind === "bool" ? `${name} = ${values[0] === "true" ? "YES" : "NO"}` : `${name} IN (${values.map(q).join(", ")})`);
    if (view.text[c.key]) out.push(`${name} CONTAINS ${q(view.text[c.key])}`);
    const { ge, le } = view.range[c.key] ?? {};
    if (ge && le) out.push(`${name} BETWEEN ${ge} AND ${le}`);
    else if (ge) out.push(`${name} >= ${ge}`);
    else if (le) out.push(`${name} <= ${le}`);
  }
  return out.join("\nAND ");
}

type Token = { t: "ref" | "str" | "word" | "sym"; v: string };

function tokenize(text: string): Token[] {
  const out: Token[] = [];
  let i = 0;
  while (i < text.length) {
    const rest = text.slice(i);
    const m =
      /^\s+/.exec(rest) ?? /^\[[^\]]*\]/.exec(rest) ?? /^"(?:[^"\\]|\\.)*"/.exec(rest) ?? /^(?:>=|<=|[(),=])/.exec(rest) ?? /^[^\s()[\]",=<>]+/.exec(rest);
    if (!m) throw new Error(rest[0] === "[" ? "A column name is missing its closing ]" : rest[0] === '"' ? "A quoted value is missing its closing quote" : `Unexpected "${rest[0]}"`);
    const s = m[0];
    i += s.length;
    if (!s.trim()) continue;
    if (s[0] === "[") out.push({ t: "ref", v: s.slice(1, -1) });
    else if (s[0] === '"') {
      try {
        out.push({ t: "str", v: JSON.parse(s) });
      } catch {
        throw new Error(`Bad quoted value ${s}`);
      }
    } else out.push({ t: /^(?:>=|<=|[(),=])$/.test(s) ? "sym" : "word", v: s });
  }
  return out;
}

export const indiaDay = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
const shiftDay = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const isRealDay = (s: string) => DAY.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && shiftDay(s, 0) === s;

export function parseFormula(text: string, columns: readonly FormulaColumn[], today = indiaDay()): { view: FormulaView; errors: string[] } {
  const view: FormulaView = { filters: {}, text: {}, range: {} };
  const errors: string[] = [];
  if (text.length > FORMULA_MAX) return { view, errors: [`The formula is longer than ${FORMULA_MAX} characters`] };
  let i = 0;
  let tokens: Token[] = [];
  const isWord = (t: Token | undefined, w: string) => t?.t === "word" && t.v.toUpperCase() === w;
  const isSym = (t: Token | undefined, s: string) => t?.t === "sym" && t.v === s;
  const fail = (what: string): never => {
    const at = tokens[i];
    throw new Error(`Expected ${what}${at ? ` near ${at.t === "ref" ? `[${at.v}]` : at.v}` : " at the end"}`);
  };
  const need = (ok: boolean, what: string) => {
    if (!ok) fail(what);
    i++;
  };
  const value = (): string => {
    const t = tokens[i];
    if (t?.t !== "str" && t?.t !== "word") return fail("a value");
    if (t.v.length > MAX_TEXT || t.v.includes("\u0000")) throw new Error(`A value is longer than ${MAX_TEXT} characters or not text`);
    i++;
    return t.v;
  };
  const day = (v: string) => (v.toUpperCase() === "TODAY" ? today : v.toUpperCase() === "YESTERDAY" ? shiftDay(today, -1) : v);

  try {
    tokens = tokenize(text);
    if (!tokens.length) return { view, errors: ["The formula is empty"] };
    for (;;) {
      const head = tokens[i];
      need(head?.t === "ref", "a [column]");
      const label = `[${head.v}]`;
      const c = columnOf(head.v, columns);
      if (!c) errors.push(`${label} is not a column of this table`);
      // A second clause of one kind on a column is refused, never "last one wins": that would show more rows than written.
      const once = (taken: boolean, set: () => void) => (taken ? errors.push(`${label} has the same condition twice`) : set());
      const bound = (side: "ge" | "le", raw: string, shift = 0) => {
        if (!c) return;
        if (c.kind !== "day" && c.kind !== "number") return void errors.push(`${label} has no date or number range`);
        const v = c.kind === "day" ? day(raw) : raw;
        if (c.kind === "day" && !isRealDay(v)) return void errors.push(`${label}: ${raw} is not a date (use YYYY-MM-DD)`);
        if (c.kind === "number" && (shift || !NUMBER.test(v))) return void errors.push(shift ? `${label}: BEFORE and AFTER are for dates` : `${label}: ${raw} is not a number`);
        once(!!view.range[c.key]?.[side], () => { view.range[c.key] = { ...view.range[c.key], [side]: shift ? shiftDay(v, shift) : v }; });
      };
      // The clause is read even for an unknown column, so the later ones still get checked.
      const op = tokens[i];
      if (isWord(op, "CONTAINS")) {
        i++;
        const v = value().trim();
        if (!v) errors.push(`${label} CONTAINS needs a value`);
        else if (c && c.kind !== "text") errors.push(`${label} cannot be searched with CONTAINS`);
        else if (c) once(c.key in view.text, () => { view.text[c.key] = v; });
      } else if (isWord(op, "IN")) {
        i++;
        need(isSym(tokens[i], "("), "(");
        const values = [value()];
        while (isSym(tokens[i], ",")) {
          i++;
          values.push(value());
        }
        need(isSym(tokens[i], ")"), ")");
        if (values.length > MAX_VALUES) errors.push(`${label} takes at most ${MAX_VALUES} values`);
        else if (c && c.kind !== "text") errors.push(`${label} has no list of values to pick with IN`);
        else if (c) once(c.key in view.filters, () => { view.filters[c.key] = values; });
      } else if (isWord(op, "BETWEEN")) {
        i++;
        bound("ge", value());
        need(isWord(tokens[i], "AND"), "AND");
        bound("le", value());
      } else if (isWord(op, "BEFORE")) {
        i++;
        bound("le", value(), -1);
      } else if (isWord(op, "AFTER")) {
        i++;
        bound("ge", value(), 1);
      } else if (isSym(op, ">=") || isSym(op, "<=")) {
        i++;
        bound(op.v === ">=" ? "ge" : "le", value());
      } else if (isSym(op, "=")) {
        i++;
        const raw = value();
        const v = raw.toUpperCase();
        if (c?.kind === "bool" && (v === "YES" || v === "NO")) once(c.key in view.filters, () => { view.filters[c.key] = [String(v === "YES")]; });
        else if (c?.kind === "day" || c?.kind === "number") {
          bound("ge", raw);
          bound("le", raw);
        } else if (c) errors.push(c.kind === "bool" ? `${label}: use = YES or = NO` : `${label}: use IN ("...") or CONTAINS "..."`);
      } else fail("CONTAINS, IN, BETWEEN, BEFORE, AFTER, >=, <= or =");

      if (i >= tokens.length) break;
      need(isWord(tokens[i], "AND"), "AND");
    }
  } catch (e) {
    errors.push((e as Error).message);
  }
  return { view, errors: [...new Set(errors)] };
}

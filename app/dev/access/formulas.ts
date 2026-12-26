"use server";

import { auth } from "@/auth";
import { ownNameOf, ownPages } from "@/lib/access/own-dockets";
import { canReadTable, isDeveloper, tablePages, type Grants } from "@/lib/access/pages";
import { logUsage } from "@/lib/access/usage-log";
import { getTableEnv } from "@/lib/dashboard/data";
import { db } from "@/lib/db";
import { TABLES, withColumns, type TableDef } from "@/lib/tables/defs";
import { parseFormula } from "@/lib/tables/formula";
import { limitTable } from "@/lib/tables/limit";
import { tableFor } from "@/lib/tables/own";
import { defaultParams } from "@/lib/tables/params";
import { fetchRows } from "@/lib/tables/query";

// The rows a person may see on a page's table, as a formula (user, 26-Dec-26). Developers only. No formula = every row.

export type FormulaTable = { name: string; title: string; pages: string[] };
export type Checked = { ok: true; shown: number; all: number } | { ok: false; error: string };

const DENIED = "Only a developer can change page access.";
const all = TABLES as unknown as Record<string, TableDef>;
const me = async () => {
  const user = (await auth())?.user;
  return isDeveloper(user) ? user! : null;
};

/** The person's formulas by table, and the tables of every page. */
export async function loadFormulas(id: string): Promise<{ tables: FormulaTable[]; formulas: Record<string, string> } | null> {
  if (!(await me())) return null;
  const rows = await db.tableFormula.findMany({ where: { userId: String(id) }, select: { table: true, formula: true } });
  return {
    tables: Object.values(all).map((d) => ({ name: d.name, title: d.title, pages: tablePages(d.name) })).filter((t) => t.pages.length),
    formulas: Object.fromEntries(rows.map((r) => [r.table, r.formula])),
  };
}

/** The table as this person reads it, before the formula; a string: why it cannot be limited. */
async function tableOf(id: string, table: string): Promise<TableDef | string> {
  const u = await db.user.findUnique({ where: { id }, select: { email: true, role: true, pages: { select: { page: true, write: true } } } });
  if (!u) return "This person no longer exists. Reload the list.";
  if (u.role === "developer") return "Developers see every row.";
  const saved = Object.fromEntries(u.pages.map((p) => [p.page, p.write ? "write" : "read"])) as Grants;
  const own = ownNameOf(u.email);
  const reader = { role: u.role, own, pages: own ? ownPages(saved) : saved };
  const def = Object.hasOwn(all, table) && canReadTable(reader, table) ? tableFor(all[table], reader) : null;
  return def ? withColumns(def) : "This person cannot open this table. Save their pages first.";
}

/** The columns a formula can name on this table. */
export async function formulaColumns(id: string, table: string): Promise<string[]> {
  if (!(await me())) return [];
  const def = await tableOf(String(id), String(table));
  return typeof def === "string" ? [] : def.columns.filter((c) => !c.hidden && c.kind !== "time").map((c) => c.label || c.key);
}

/** Does the formula fit the table, and how many rows does it leave? */
export async function checkFormula(input: { id: string; table: string; formula: string }): Promise<Checked> {
  if (!(await me())) return { ok: false, error: DENIED };
  const def = await tableOf(String(input.id), String(input.table));
  if (typeof def === "string") return { ok: false, error: def };
  const { errors } = parseFormula(String(input.formula), def.columns);
  if (errors.length) return { ok: false, error: `${errors.join(". ")}.` };
  try {
    const p = { ...defaultParams(def, "FLOW"), size: 5 };
    const env = await getTableEnv("FLOW");
    const [some, every] = await Promise.all([limitTable(def, input.formula).then((d) => fetchRows(d, p, env)), fetchRows(def, p, env)]);
    return { ok: true, shown: some.total, all: every.total };
  } catch (e) {
    console.error(`[access] formula check ${input.table}`, e);
    return { ok: false, error: "Could not run the formula on this table. It was not saved." };
  }
}

/** Saves the person's formula for one table; empty removes it, and they see every row again. Logged. */
export async function saveFormula(input: { id: string; table: string; formula: string }): Promise<Checked | { ok: true }> {
  const by = await me();
  if (!by) return { ok: false, error: DENIED };
  const [userId, table, formula] = [String(input.id), String(input.table), String(input.formula).trim()];
  const checked = formula ? await checkFormula({ id: userId, table, formula }) : ({ ok: true } as const);
  if (!checked.ok) return checked;
  const key = { userId_table: { userId, table } };
  const old = await db.tableFormula.findUnique({ where: key, select: { formula: true } });
  if ((old?.formula ?? "") === formula) return checked;
  const values = { formula, updatedBy: by.email ?? "", updatedAt: new Date() };
  if (formula) await db.tableFormula.upsert({ where: key, create: { userId, table, ...values }, update: values });
  else await db.tableFormula.deleteMany({ where: { userId, table } });
  const who = await db.user.findUnique({ where: { id: userId }, select: { email: true } });
  await logUsage(by, [{ kind: "edit", screen: "/dev/access", what: `user:${who?.email ?? userId}`, field: `rows of ${table}`, old: old?.formula ?? "every row", new: formula || "every row" }]);
  return checked;
}

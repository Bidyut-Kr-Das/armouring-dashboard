// The rows of a table one person may see (user, 26-Dec-26): a formula set by a developer on /dev/access, per person and table.
// No formula = every row, the default. It goes inside the table's own source, so the rows, counts, figures, filter choices,
// and export all follow it. A formula that no longer fits the table (a renamed column) shows no rows, never all.
import { Prisma } from "../generated/prisma/client.ts";
import { isDeveloper } from "../access/pages.ts";
import type { Db } from "../tender/sql.ts";
import { isRowsDef, withColumns, type TableDef } from "./defs.ts";
import { indiaDay, parseFormula } from "./formula.ts";
import { matcher } from "./memory.ts";
import { defaultParams } from "./params.ts";
import { buildWhere } from "./query.ts";

type Reader = { id?: string | null; role?: string | null } | null | undefined;

/** The person's formula for a table; null: none, he sees every row. Developers are never limited. */
export async function formulaFor(db: Db, user: Reader, table: string): Promise<string | null> {
  if (!user?.id || isDeveloper(user)) return null;
  return (await read(db, `SELECT formula FROM table_formula WHERE user_id = $1 AND table_name = $2`, [user.id, table]))[0]?.formula ?? null;
}

/** Has the person a formula on any table? The assistant and the AI connector read the plant's data past the tables, so they are closed to him. */
export const hasFormula = async (db: Db, user: Reader): Promise<boolean> =>
  !!user?.id && !isDeveloper(user) && (await read(db, `SELECT 1 FROM table_formula WHERE user_id = $1 LIMIT 1`, [user.id])).length > 0;

async function read(db: Db, sql: string, params: unknown[]) {
  try {
    return (await db.query(sql, params)).rows;
  } catch (e) {
    // Before the migration has run nobody can have a formula. Any other failure stops the read.
    if (/table_formula[\s\S]*does not exist/.test(String((e as Error)?.message))) return [];
    throw e;
  }
}

/** The table with only the rows the formula lets through; the same object without one. */
export async function limitTable(def: TableDef, formula: string | null, today = indiaDay()): Promise<TableDef> {
  if (formula === null) return def;
  const full = await withColumns(def);
  const { view, errors } = parseFormula(formula, full.columns, today);
  if (errors.length) console.error(`[tables] formula closes ${def.name}: ${errors.join("; ")}`);
  const p = { ...defaultParams(full, ""), ...view };
  if (isRowsDef(full)) {
    const keep = errors.length ? () => false : matcher(full, p);
    return { ...full, rows: async (scope) => (await full.rows(scope)).filter(keep) };
  }
  const where = errors.length ? Prisma.sql`FALSE` : buildWhere(full, p);
  return { ...full, source: (scope) => Prisma.sql`(SELECT * FROM ${full.source(scope)} WHERE ${where}) t` };
}

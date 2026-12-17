// A table as a person kept to the dockets allocated to him reads it (lib/access/own-dockets.ts): his rows, without the costing columns.
import { Prisma } from "../generated/prisma/client.ts";
import { BY_RECORD, COSTING_COLUMNS, COSTING_FILE, OWN_TABLES } from "../access/own-dockets.ts";
import { isRowsDef, type TableDef } from "./defs.ts";

/** The dockets allocated to this person ("Allocated To" may hold several names), as SQL; `name` = the place of the bound name. */
export const ownDocketsText = (name: string) =>
  `(SELECT btrim(st."docketNumber") FROM "SmartsheetTender" st WHERE EXISTS (SELECT 1 FROM unnest(string_to_array(coalesce(st."allocatedTo", ''), ',')) a WHERE upper(btrim(a)) = ${name}))`;
const ownDocketsSql = (name: string) => { const [before, after] = ownDocketsText("?").split("?"); return Prisma.sql`${Prisma.raw(before)}${name}${Prisma.raw(after)}`; };

/** The costing files taken out of a cell that lists files as JSON [{ id, name }]. */
const noCostingFiles = (col: Prisma.Sql) => Prisma.sql`(SELECT json_agg(f)::text FROM json_array_elements(${col}::json) f WHERE coalesce(f->>'name', '') !~* ${COSTING_FILE})`;

/** null: not his to read. */
export function ownTable(def: TableDef, name: string): TableDef | null {
  if (!Object.hasOwn(OWN_TABLES, def.name)) return null;
  const docket = OWN_TABLES[def.name];
  if (docket === null) return def;
  if (isRowsDef(def)) return null; // no such table is on the list: closed rather than read whole
  const columns = def.columns
    .filter((c) => !COSTING_COLUMNS.has(c.key))
    .map((c) => ({ ...c, ...(c.ranges && { ranges: c.ranges.filter((r) => !COSTING_COLUMNS.has(r.key)) }), ...(c.note && COSTING_COLUMNS.has(c.note) && { note: undefined }) }));
  if (docket === BY_RECORD)
    return { ...def, columns, source: (scope) => Prisma.sql`(SELECT t.* FROM ${def.source(scope)} WHERE EXISTS (SELECT 1 FROM gtp_docket g WHERE g."id" = ${scope.key ?? ""} AND btrim(g."docketNumber") IN ${ownDocketsSql(name)})) t` };
  // Only the columns left are taken from the table, so a costing column cannot be reached by a filter or a sort either.
  const cols = columns.flatMap((c) => {
    const own = Prisma.raw(`own."${c.key}"`);
    return [c.key === "attachmentFiles" ? Prisma.sql`${noCostingFiles(own)} AS ${Prisma.raw(`"${c.key}"`)}` : own, ...(c.array ? [Prisma.raw(`own."${c.key}Arr"`)] : [])];
  });
  const file = def.columns.some((c) => c.key === "file") ? Prisma.sql`AND coalesce(own."file", '') !~* ${COSTING_FILE}` : Prisma.empty;
  return {
    ...def, columns, stats: def.stats?.filter((s) => !s.filter || !COSTING_COLUMNS.has(s.filter.key)),
    source: (scope) => Prisma.sql`(SELECT ${Prisma.join(cols)} FROM (SELECT * FROM ${def.source(scope)}) own WHERE btrim(own.${Prisma.raw(`"${docket}"`)}) IN ${ownDocketsSql(name)} ${file}) t`,
  };
}

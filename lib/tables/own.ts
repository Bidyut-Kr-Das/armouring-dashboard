// A table as its reader may see it: a person kept to the dockets allocated to him (lib/access/own-dockets.ts) reads his rows, without the
// costing columns; everyone reads it without the column sets he has not been given (lib/access/columns.ts).
import { Prisma } from "../generated/prisma/client.ts";
import { closedFiles, closedSets, COLUMN_TABLES, onlyPart, type ColumnSet } from "../access/columns.ts";
import { BY_RECORD, COSTING_COLUMNS, COSTING_FILE, OWN_TABLES } from "../access/own-dockets.ts";
import { isRowsDef, type SqlTableDef, type TableDef } from "./defs.ts";

/** The dockets allocated to this person ("Allocated To" may hold several names), as SQL; `name` = the place of the bound name. */
export const ownDocketsText = (name: string) =>
  `(SELECT btrim(st."docketNumber") FROM "SmartsheetTender" st WHERE EXISTS (SELECT 1 FROM unnest(string_to_array(coalesce(st."allocatedTo", ''), ',')) a WHERE upper(btrim(a)) = ${name}))`;
const ownDocketsSql = (name: string) => { const [before, after] = ownDocketsText("?").split("?"); return Prisma.sql`${Prisma.raw(before)}${name}${Prisma.raw(after)}`; };

/** The closed files taken out of a cell that lists files as JSON [{ id, name }]. */
const withoutFiles = (col: Prisma.Sql, files: string) => Prisma.sql`(SELECT json_agg(f)::text FROM json_array_elements(${col}::json) f WHERE coalesce(f->>'name', '') !~* ${files})`;

/** The columns left when the `closed` ones are taken out: also from another column's ranges and note. */
const openColumns = (def: SqlTableDef, closed: (key: string) => boolean) => def.columns
  .filter((c) => !closed(c.key))
  .map((c) => ({ ...c, ...(c.ranges && { ranges: c.ranges.filter((r) => !closed(r.key)) }), ...(c.note && closed(c.note) && { note: undefined }) }));

/** The table without the `closed` columns and the `files` (a name regex) among a docket's files, its rows kept to `where`. */
function strip(def: SqlTableDef, closed: (key: string) => boolean, files: string, where: Prisma.Sql): SqlTableDef {
  const columns = openColumns(def, closed);
  // Only the columns left are taken from the table, so a closed column cannot be reached by a filter or a sort either.
  const cols = columns.flatMap((c) => {
    const own = Prisma.raw(`own."${c.key}"`);
    return [c.key === "attachmentFiles" && files ? Prisma.sql`${withoutFiles(own, files)} AS ${Prisma.raw(`"${c.key}"`)}` : own, ...(c.array ? [Prisma.raw(`own."${c.key}Arr"`)] : [])];
  });
  const file = files && def.name === "tq-docket-attachments" ? Prisma.sql`AND coalesce(own."file", '') !~* ${files}` : Prisma.empty;
  return {
    ...def, columns, stats: def.stats?.filter((s) => !s.filter || !closed(s.filter.key)),
    source: (scope) => Prisma.sql`(SELECT ${Prisma.join(cols)} FROM (SELECT * FROM ${def.source(scope)}) own WHERE ${where} ${file}) t`,
  };
}

/** null: not his to read. */
export function ownTable(def: TableDef, name: string): TableDef | null {
  if (!Object.hasOwn(OWN_TABLES, def.name)) return null;
  const docket = OWN_TABLES[def.name];
  if (docket === null) return def;
  if (isRowsDef(def)) return null; // no such table is on the list: closed rather than read whole
  const closed = (k: string) => COSTING_COLUMNS.has(k);
  if (docket === BY_RECORD)
    return { ...def, columns: openColumns(def, closed), source: (scope) => Prisma.sql`(SELECT t.* FROM ${def.source(scope)} WHERE EXISTS (SELECT 1 FROM gtp_docket g WHERE g."id" = ${scope.key ?? ""} AND btrim(g."docketNumber") IN ${ownDocketsSql(name)})) t` };
  return strip(def, closed, COSTING_FILE, Prisma.sql`btrim(own.${Prisma.raw(`"${docket}"`)}) IN ${ownDocketsSql(name)}`);
}

/** The table without the column sets `closed` to its reader (lib/access/columns.ts); null: a table only those columns open. The same object when nothing is taken out. */
export function columnTable(def: TableDef, closed: ColumnSet[]): TableDef | null {
  if (!closed.length) return def;
  if (closed.some((s) => s.tables.includes(def.name))) return null;
  const costing = closed.some((s) => s.key === "col:costing");
  if (isRowsDef(def)) // Business Flow's enquiries: the stored costing sheet is its only such column
    return costing && /^flow-enquiries/.test(def.name) ? { ...def, columns: def.columns.filter((c) => c.key !== "attachment"), rows: async (scope) => (await def.rows(scope)).map((r) => ({ ...r, attachment: null })) } : def;
  const narrowed = COLUMN_TABLES.includes(def.name);
  if (!narrowed && def.name !== "tq-docket-attachments") return def;
  return strip(def, (k) => narrowed && (closed.some((s) => s.column.test(k)) || (costing && COSTING_COLUMNS.has(k))), closedFiles(closed), Prisma.sql`true`);
}

/** For a person given one part only, cable or conductor (lib/access/columns.ts onlyPart): the docket list drops the dockets that hold only the other part, the line tables the other part's lines. */
const PART_LINES: Record<string, string> = { "tq-item-compare": "id", "tq-items": "id", "tq-item-docs": "id", "tq-pv-terms": "id" };
export function partTable(def: TableDef, part: "C" | "CO" | null): TableDef {
  if (!part || isRowsDef(def)) return def;
  const [mine, other] = part === "C" ? ['"cableLines"', '"conductorLines"'] : ['"conductorLines"', '"cableLines"'];
  if (def.name === "tq-enquiries") return strip(def, () => false, "", Prisma.sql`NOT (own.${Prisma.raw(other)} > 0 AND own.${Prisma.raw(mine)} = 0)`);
  const id = PART_LINES[def.name];
  return id ? strip(def, () => false, "", Prisma.sql`own.${Prisma.raw(`"${id}"`)}::text NOT IN (SELECT pl.id::text FROM enquiry_item pl WHERE pl.part = ${part === "C" ? "CO" : "C"})`) : def;
}

type Reader = { role?: string | null; pages?: Record<string, unknown> | null; own?: string | null } | null | undefined;
/** The table as this reader may see it; null: not his to read. */
export function tableFor(def: TableDef, user: Reader): TableDef | null {
  const mine = user?.own ? ownTable(def, user.own) : def;
  const open = mine && columnTable(mine, closedSets(user));
  return open && partTable(open, onlyPart(user));
}

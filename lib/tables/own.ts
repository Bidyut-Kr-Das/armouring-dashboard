// A table as its reader may see it: a person kept to the dockets allocated to him (lib/access/own-dockets.ts) reads his rows, without the
// costing columns; everyone reads it without the column sets he has not been given (lib/access/columns.ts).
import { Prisma } from "../generated/prisma/client.ts";
import { closedFiles, closedSets, COLUMN_TABLES, onlyPart, type ColumnSet } from "../access/columns.ts";
import { BY_RECORD, COSTING_COLUMNS, COSTING_FILE, OWN_TABLES } from "../access/own-dockets.ts";
import { isRowsDef, type SqlTableDef, type TableDef } from "./defs.ts";
import { priceListLineSql } from "./defs-tender.ts";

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
/** `over`: a column's value from another expression (key -> SQL, also "<key>Arr"), with the `join` those expressions read. */
function strip(def: SqlTableDef, closed: (key: string) => boolean, files: string, where: Prisma.Sql, over: Record<string, string> = {}, join = ""): SqlTableDef {
  const columns = openColumns(def, closed);
  // Only the columns left are taken from the table, so a closed column cannot be reached by a filter or a sort either.
  const cols = columns.flatMap((c) => {
    const col = (k: string) => Prisma.raw(over[k] ? `${over[k]} AS "${k}"` : `own."${k}"`);
    const own = Prisma.raw(`own."${c.key}"`);
    return [c.key === "attachmentFiles" && files ? Prisma.sql`${withoutFiles(own, files)} AS ${Prisma.raw(`"${c.key}"`)}` : col(c.key), ...(c.array ? [col(`${c.key}Arr`)] : [])];
  });
  const file = files && def.name === "tq-docket-attachments" ? Prisma.sql`AND coalesce(own."file", '') !~* ${files}` : Prisma.empty;
  return {
    ...def, columns, stats: def.stats?.filter((s) => !s.filter || !closed(s.filter.key)),
    source: (scope) => Prisma.sql`(SELECT ${Prisma.join(cols)} FROM (SELECT * FROM ${def.source(scope)}) own ${Prisma.raw(join)} WHERE ${where} ${file}) t`,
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

/** For a person given one part only, cable or conductor (lib/access/columns.ts onlyPart): the docket list keeps only the dockets with lines of that part, the line tables only its lines. */
const PART_LINES: Record<string, string> = { "tq-item-compare": "id", "tq-items": "id", "tq-item-docs": "id", "tq-pv-terms": "id" };
export function partTable(def: TableDef, part: "C" | "CO" | null): TableDef {
  if (!part || isRowsDef(def)) return def;
  const [mine, other] = part === "C" ? ['"cableLines"', '"conductorLines"'] : ['"conductorLines"', '"cableLines"'];
  if (def.name === "tq-enquiries") {
    // a docket of both kinds: the row's own line columns from his part's lines only, and no count of the other part (user, 24-Dec-26)
    const mixed = `own."lineCount" > own.${mine}`; // it holds lines that are not his: the other part's, or undecided ones
    const join = `LEFT JOIN LATERAL (
      SELECT string_agg(coalesce(nullif(btrim(i.propose_erp_item), ''), nullif(btrim(i.party_item_name), ''), '-'), '; ' ORDER BY i.id) AS items,
             string_agg(coalesce(trim(to_char(i.qty, 'FM999999990.###')) || coalesce(' ' || nullif(btrim(i.unit), ''), ''), '-'), '; ' ORDER BY i.id) AS qtys,
             string_agg(coalesce(nullif(btrim(i.std_length::text), ''), '-'), '; ' ORDER BY i.id) AS std_lengths,
             string_agg(coalesce(trim(to_char(p.price_ex_gst, 'FM99999999990.00')), '-'), '; ' ORDER BY i.id) AS prices,
             string_agg(coalesce(${priceListLineSql("i")}, '-'), '; ' ORDER BY i.id) AS pl_prices,
             coalesce(array_remove(array_agg(DISTINCT nullif(btrim(i.party_item_name), '')), NULL), ARRAY[]::text[]) AS party_items,
             coalesce(array_remove(array_agg(DISTINCT nullif(btrim(i.propose_erp_item), '')), NULL), ARRAY[]::text[]) AS erp_items, count(*)::int AS lines
        FROM enquiry_item i LEFT JOIN LATERAL (SELECT c.price_ex_gst FROM item_costing c JOIN costing_run r ON r.id = c.run_id WHERE c.item_id = i.id ORDER BY r.revision DESC, c.id DESC LIMIT 1) p ON true
       WHERE ${mixed} AND i.docket_no = own."docketNumber" AND i.deleted_at IS NULL AND i.part = '${part === "C" ? "C" : "CO"}') pl ON true`;
    const pick = (k: string, expr: string) => [k, `CASE WHEN ${mixed} THEN ${expr} ELSE own."${k}" END`];
    const over = Object.fromEntries([pick("itemName", "pl.items"), pick("tenderQty", "pl.qtys"), pick("lineQty", "pl.qtys"), pick("lineStdLength", "pl.std_lengths"), pick("linePrice", "pl.prices"), pick("linePriceList", `CASE WHEN own."tenderPurchase" ILIKE 'tender' THEN pl.pl_prices END`),
      pick("linePartyItem", "array_to_string(pl.party_items, '; ')"), pick("linePartyItemArr", "pl.party_items"), pick("lineErpItem", "array_to_string(pl.erp_items, '; ')"), pick("lineErpItemArr", "pl.erp_items"),
      pick("lineCount", "pl.lines"), [other.slice(1, -1), "0"]]);
    return strip(def, () => false, "", Prisma.sql`own.${Prisma.raw(mine)} > 0`, over, join);
  }
  const id = PART_LINES[def.name];
  return id ? strip(def, () => false, "", Prisma.sql`own.${Prisma.raw(`"${id}"`)}::text IN (SELECT pl.id::text FROM enquiry_item pl WHERE pl.part = ${part})`) : def;
}

type Reader = { role?: string | null; pages?: Record<string, unknown> | null; own?: string | null } | null | undefined;
/** The table as this reader may see it; null: not his to read. */
export function tableFor(def: TableDef, user: Reader): TableDef | null {
  const mine = user?.own ? ownTable(def, user.own) : def;
  const open = mine && columnTable(mine, closedSets(user));
  return open && partTable(open, onlyPart(user));
}

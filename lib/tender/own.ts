// Is this docket, item line or file one of the person's own (lib/access/own-dockets.ts)?
import { closedFiles, closedSets } from "../access/columns.ts";
import { isCostingFile, ownNameOf } from "../access/own-dockets.ts";
import { Prisma } from "../generated/prisma/client.ts";
import { isRowsDef, TABLES, type TableDef } from "../tables/defs.ts";
import { formulaFor, limitTable } from "../tables/limit.ts";
import { tableFor } from "../tables/own.ts";
import type { Db } from "./sql.ts";

type User = { id?: string | null; email?: string | null; role?: string | null; pages?: Record<string, unknown> | null } | null | undefined;
/** Is this person kept to some dockets: the ones allocated to him, or the ones his formula on the Enquiries list lets through (lib/tables/limit.ts)? */
export const keptToDockets = async (db: Db, user: User): Promise<boolean> => !!ownNameOf(user?.email) || (await formulaFor(db, user, "tq-enquiries")) !== null;
/** The docket is on the Enquiries list as his formula leaves it; true without a formula. */
async function formulaOpens(db: Db, user: User, docket: unknown): Promise<boolean> {
  const formula = await formulaFor(db, user, "tq-enquiries");
  if (formula === null) return true;
  const seen = tableFor(TABLES["tq-enquiries"] as TableDef, user);
  const def = seen && (await limitTable(seen, formula));
  if (!def || isRowsDef(def)) return false;
  const found = Prisma.sql`SELECT 1 FROM ${def.source({ machine: "FLOW", since: new Date(), key: "" })} WHERE btrim("docketNumber") = btrim(${String(docket ?? "")}) LIMIT 1`;
  return (await db.query(found.text, found.values)).rows.length > 0;
}
/** True for everyone who is not kept to some dockets; for one who is, only when the docket is his. */
export async function mayOpenDocket(db: Db, user: User, docket: unknown): Promise<boolean> {
  const name = ownNameOf(user?.email);
  if (!(await formulaOpens(db, user, docket))) return false;
  if (!name) return true;
  return (await db.query(`SELECT EXISTS (SELECT 1 FROM "SmartsheetTender" s, unnest(string_to_array(coalesce(s."allocatedTo", ''), ',')) a WHERE btrim(s."docketNumber") = btrim($1) AND upper(btrim(a)) = $2) AS ok`, [String(docket ?? ""), name])).rows[0].ok === true;
}
export async function mayOpenItem(db: Db, user: User, itemId: unknown): Promise<boolean> {
  if (!(await keptToDockets(db, user))) return true;
  const r = (await db.query(`SELECT docket_no FROM enquiry_item WHERE id::text = $1`, [String(itemId ?? "")])).rows[0];
  return !!r && mayOpenDocket(db, user, r.docket_no);
}
/** A file of a kind (costing, GTP, CSD, drum drawing: by its name) whose column set this reader has not been given (lib/access/columns.ts). */
export async function fileClosed(db: Db, user: User, id: string): Promise<boolean> {
  const files = closedFiles(closedSets(user));
  return !!files && (await db.query(`SELECT 1 FROM attachment WHERE id::text = $1 AND filename ~* $2`, [id, files])).rows.length > 0;
}
export const FILE_CLOSED = "This kind of file is not given to you. A developer gives it on Page access.";
export async function mayOpenAttachment(db: Db, user: User, id: string): Promise<boolean> {
  if (!(await keptToDockets(db, user))) return true;
  const r = (await db.query(`SELECT docket_no, filename FROM attachment WHERE id::text = $1`, [id])).rows[0];
  return !!r && !(ownNameOf(user?.email) && isCostingFile(r.filename)) && mayOpenDocket(db, user, r.docket_no);
}
export const NOT_YOURS = "This enquiry is not open to you.";

/** For a route: the refusal when what it is asked for belongs to a docket not allocated to this person, else null. */
export async function ownRefusal(db: Db, user: User, what: { docket?: unknown; item?: unknown; record?: unknown; doc?: unknown }): Promise<Response | null> {
  if (!(await keptToDockets(db, user))) return null;
  const docketOf = async (sql: string, id: unknown) => (await db.query(sql, [String(id)])).rows[0]?.docket;
  const ok = what.docket != null ? await mayOpenDocket(db, user, what.docket)
    : what.item != null ? await mayOpenItem(db, user, what.item)
    : what.record != null ? await mayOpenDocket(db, user, await docketOf(`SELECT "docketNumber" AS docket FROM gtp_docket WHERE "id" = $1`, what.record))
    : what.doc != null ? await mayOpenDocket(db, user, await docketOf(`SELECT docket_no AS docket FROM item_document WHERE id::text = $1`, what.doc))
    : false;
  return ok ? null : Response.json({ error: NOT_YOURS }, { status: 403 });
}

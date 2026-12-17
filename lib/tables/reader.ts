import { auth } from "@/auth";
import { canReadTable } from "@/lib/access/pages";
import type { TableDef } from "./defs";
import { ownTable } from "./own";

/** For /api/tables: the signed-in reader's role ("" without one), or null when not signed in. */
export const readerRole = async (): Promise<string | null> => {
  const user = (await auth())?.user;
  return user ? (user.role ?? "") : null;
};

/** For /api/tables: a 404 when the reader may not open any page that shows the table (lib/access/pages.ts), else null. */
export async function tableRefusal(table: string): Promise<Response | null> {
  const user = (await auth())?.user;
  return canReadTable(user, table) ? null : Response.json({ error: "Unknown table" }, { status: 404, headers: { "Cache-Control": "no-store" } });
}

/** For /api/tables: a person kept to his own dockets reads each table narrowed to them (lib/tables/own.ts); everyone else reads it whole. */
export const readerTable = async (def: TableDef): Promise<TableDef | null> => {
  const own = (await auth())?.user?.own;
  return own ? ownTable(def, own) : def;
};

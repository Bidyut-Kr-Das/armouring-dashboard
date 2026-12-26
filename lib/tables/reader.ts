import { auth } from "@/auth";
import { canReadTable } from "@/lib/access/pages";
import { db } from "@/lib/db";
import { prismaDb } from "@/lib/tender/sql";
import type { TableDef } from "./defs";
import { formulaFor, limitTable } from "./limit";
import { tableFor } from "./own";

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

/** The table with only the rows the reader's formula lets through (lib/tables/limit.ts); the same object when he has none. */
export const readerRows = async (def: TableDef): Promise<TableDef> => limitTable(def, await formulaFor(prismaDb(db), (await auth())?.user, def.name));

/** For /api/tables and the assistant: each table as its reader may see it (lib/tables/own.ts): his own dockets, without the column sets not given to him, and the rows of his formula. */
export const readerTable = async (def: TableDef): Promise<TableDef | null> => {
  const mine = tableFor(def, (await auth())?.user);
  return mine && readerRows(mine);
};

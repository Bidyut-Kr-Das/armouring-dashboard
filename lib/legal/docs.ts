// Legal desk (MD, 22-Dec-26): the company app shows the MD's Legal app on claude.ai as an exact copy, colours and all
// (app/legal/desk), on the same records kept the same way: one JSON document per (collection, id) in legal_doc.
// Both apps stay in use; legal_sync (MCP) keeps them in step, the newer copy of each document winning.
// The Meeting Board (lib/meeting/docs.ts) keeps its records the same way in meeting_doc, through docStore below.
import type { Prisma, PrismaClient } from "../generated/prisma/client.ts";

export type Doc = { id: string; data: Record<string, unknown> };
type Table = PrismaClient["legalDoc"];
type Db = Pick<PrismaClient, "$transaction">;

const ID = /^[A-Za-z0-9_.-]{1,80}$/;
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.round(v) : 0);
const plain = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
/** JSON with object keys sorted: Postgres jsonb keeps its own key order, so equal documents compare equal. */
const canon = (v: unknown): string =>
  Array.isArray(v) ? `[${v.map(canon).join(",")}]` : plain(v) ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canon(v[k])}`).join(",")}}` : JSON.stringify(v ?? null);
const GONE = "__deleted__";
const gone = (d: unknown) => plain(d) && d[GONE] === true;
/** Who a sync writes as (app/api/mcp/route.ts): a document last written so is in step with the claude.ai app. */
const fromThere = (by: string | null) => !!by?.startsWith("MCP ");

/**
 * The records of one claude.ai app copied here: one JSON document per (collection, id) in `table`.
 * `deletes`: a delete here is kept as a mark, so the sync can pass it on (the Legal app never deletes; the Meeting Board
 * does, on Reopen). `stamp`: when a document was last changed, from its own fields.
 */
export function docStore<C extends string>(o: {
  collections: readonly C[];
  table: (db: never) => Table;
  /** As in "Not a Legal desk record." */
  name: string;
  deletes?: boolean;
  stamp?: (d: Record<string, unknown>) => number;
}) {
  const t = (db: unknown) => o.table(db as never);
  const stamp = o.stamp ?? ((d) => num(d.updatedAt));
  const isCollection = (c: unknown): c is C => (o.collections as readonly unknown[]).includes(c);

  /** "cards/p-reply" -> ["cards", "p-reply"]; null when it is not one of these documents. */
  function parsePath(p: unknown): [C, string] | null {
    const [c, id, more] = typeof p === "string" ? p.split("/") : [];
    return isCollection(c) && ID.test(id ?? "") && more === undefined ? [c, id] : null;
  }

  /** Every document of one collection, as the app reads it. */
  async function listDocs(db: Db, c: C): Promise<Doc[]> {
    const rows = await t(db).findMany({ where: { collection: c }, orderBy: { docId: "asc" } });
    return rows.filter((r) => !gone(r.data)).map((r) => ({ id: r.docId, data: r.data as Record<string, unknown> }));
  }

  /** One write from the page: set (whole document), update (these fields; {"__delete__": true} removes one), delete. */
  async function writeDoc(db: Db, path: string, op: "set" | "update" | "delete", data: unknown, by: string) {
    const p = parsePath(path);
    if (!p) throw new Error(`Not a ${o.name} record.`);
    const [collection, docId] = p;
    const where = { collection_docId: { collection, docId } };
    const now = Date.now();
    if (op === "delete") {
      if (!o.deletes) return void (await t(db).deleteMany({ where: { collection, docId } }));
      const row = { data: { [GONE]: true, updatedAt: now } as Prisma.InputJsonValue, at: BigInt(now), updatedBy: by };
      return void (await t(db).upsert({ where, create: { collection, docId, ...row }, update: row }));
    }
    if (!plain(data)) throw new Error("Nothing to save.");
    await db.$transaction(async (tx) => {
      const had = await t(tx).findUnique({ where });
      if (op === "update" && (!had || gone(had.data))) throw new Error("This record is no longer there.");
      const next: Record<string, unknown> = op === "set" ? { ...data } : { ...(had?.data as Record<string, unknown>) };
      if (op === "update")
        for (const [k, v] of Object.entries(data)) {
          if (plain(v) && v.__delete__ === true) delete next[k];
          else next[k] = v;
        }
      next.updatedAt = now; // the newer copy wins in the sync, so every change here is stamped
      const row = { data: next as Prisma.InputJsonValue, at: BigInt(now), updatedBy: by };
      await t(tx).upsert({ where, create: { collection, docId, ...row }, update: row });
    });
  }

  /**
   * Brings this copy in step with the claude.ai app's documents (all of each collection sent). A document is taken from
   * there unless this copy is newer; the documents that are newer here, or only here, come back for Claude to write there.
   * Without `deletes` nothing is deleted. With it: a document deleted here comes back in deleted_here, to delete there;
   * one that was in step and is no longer sent was deleted there, and goes here too.
   */
  async function syncDocs(db: Db, sent: { collection: C; docs: Doc[] }[], by: string) {
    const out = { taken: 0, same: 0, removed: 0, newer_here: [] as { path: string; data: Record<string, unknown> }[], deleted_here: [] as string[] };
    await db.$transaction(async (tx) => {
      for (const { collection, docs } of sent) {
        const here = new Map((await t(tx).findMany({ where: { collection } })).map((r) => [r.docId, r]));
        for (const d of docs) {
          if (!ID.test(d.id)) continue;
          const mine = here.get(d.id);
          here.delete(d.id);
          const where = { collection_docId: { collection, docId: d.id } };
          const theirs = stamp(d.data), ours = mine ? Number(mine.at) : -1;
          if (mine && ours > theirs) {
            if (gone(mine.data)) out.deleted_here.push(`${collection}/${d.id}`);
            else out.newer_here.push({ path: `${collection}/${d.id}`, data: mine.data as Record<string, unknown> });
          } else if (mine && canon(mine.data) === canon(d.data)) {
            out.same++;
            // written back there as it is here: now in step, so its removal there is a removal, not a change made here
            if (o.deletes && !fromThere(mine.updatedBy)) await t(tx).update({ where, data: { updatedBy: by } });
          } else {
            const row = { data: d.data as Prisma.InputJsonValue, at: BigInt(theirs), updatedBy: by };
            await t(tx).upsert({ where, create: { collection, docId: d.id, ...row }, update: row });
            out.taken++;
          }
        }
        for (const [id, r] of here) {
          if (o.deletes && (gone(r.data) || fromThere(r.updatedBy))) {
            await t(tx).deleteMany({ where: { collection, docId: id } });
            if (!gone(r.data)) out.removed++;
          } else out.newer_here.push({ path: `${collection}/${id}`, data: r.data as Record<string, unknown> });
        }
      }
    }, { timeout: 120_000 });
    return out;
  }

  return { isCollection, parsePath, listDocs, writeDoc, syncDocs };
}

export const DOC_COLLECTIONS = ["desks", "cards", "runs", "devlist"] as const;
export type DocCollection = (typeof DOC_COLLECTIONS)[number];
export const { isCollection, parsePath, listDocs, writeDoc, syncDocs } = docStore({ collections: DOC_COLLECTIONS, table: (db: Pick<PrismaClient, "legalDoc">) => db.legalDoc, name: "Legal desk" });

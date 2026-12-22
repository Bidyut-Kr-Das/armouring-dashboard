// Legal desk (MD, 22-Dec-26): the company app shows the MD's Legal app on claude.ai as an exact copy, colours and all
// (app/legal/desk), on the same records kept the same way: one JSON document per (collection, id) in legal_doc.
// Both apps stay in use; legal_sync (MCP) keeps them in step, the newer copy of each document winning.
import type { Prisma, PrismaClient } from "../generated/prisma/client.ts";

export const DOC_COLLECTIONS = ["desks", "cards", "runs", "devlist"] as const;
export type DocCollection = (typeof DOC_COLLECTIONS)[number];
export type Doc = { id: string; data: Record<string, unknown> };

type Db = Pick<PrismaClient, "legalDoc" | "$transaction">;
const ID = /^[A-Za-z0-9_.-]{1,80}$/;

export const isCollection = (c: unknown): c is DocCollection => (DOC_COLLECTIONS as readonly unknown[]).includes(c);

/** "cards/p-reply" -> ["cards", "p-reply"]; null when it is not a Legal desk document. */
export function parsePath(p: unknown): [DocCollection, string] | null {
  const [c, id, more] = typeof p === "string" ? p.split("/") : [];
  return isCollection(c) && ID.test(id ?? "") && more === undefined ? [c, id] : null;
}

const stamp = (d: Record<string, unknown>) => (typeof d.updatedAt === "number" && Number.isFinite(d.updatedAt) ? Math.round(d.updatedAt) : 0);
const plain = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
/** JSON with object keys sorted: Postgres jsonb keeps its own key order, so equal documents compare equal. */
const canon = (v: unknown): string =>
  Array.isArray(v) ? `[${v.map(canon).join(",")}]` : plain(v) ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canon(v[k])}`).join(",")}}` : JSON.stringify(v ?? null);

/** Every document of one collection, as the Legal app reads it. */
export async function listDocs(db: Db, c: DocCollection): Promise<Doc[]> {
  const rows = await db.legalDoc.findMany({ where: { collection: c }, orderBy: { docId: "asc" } });
  return rows.map((r) => ({ id: r.docId, data: r.data as Record<string, unknown> }));
}

/** One write from the page: set (whole document), update (these fields; {"__delete__": true} removes one), delete. */
export async function writeDoc(db: Db, path: string, op: "set" | "update" | "delete", data: unknown, by: string) {
  const p = parsePath(path);
  if (!p) throw new Error("Not a Legal desk record.");
  const [collection, docId] = p;
  const where = { collection_docId: { collection, docId } };
  if (op === "delete") return void (await db.legalDoc.deleteMany({ where: { collection, docId } }));
  if (!plain(data)) throw new Error("Nothing to save.");
  const now = Date.now();
  await db.$transaction(async (tx) => {
    const had = await tx.legalDoc.findUnique({ where });
    if (op === "update" && !had) throw new Error("This record is no longer there.");
    const next: Record<string, unknown> = op === "set" ? { ...data } : { ...(had?.data as Record<string, unknown>) };
    if (op === "update")
      for (const [k, v] of Object.entries(data)) {
        if (plain(v) && v.__delete__ === true) delete next[k];
        else next[k] = v;
      }
    next.updatedAt = now; // the newer copy wins in legal_sync, so every change here is stamped
    const row = { data: next as Prisma.InputJsonValue, at: BigInt(now), updatedBy: by };
    await tx.legalDoc.upsert({ where, create: { collection, docId, ...row }, update: row });
  });
}

/**
 * Brings this copy in step with the Legal app's documents (all of each collection sent). A document is taken from there
 * unless this copy is newer (updatedAt); the documents that are newer here, or only here, come back for Claude to write
 * there. Nothing is deleted.
 */
export async function syncDocs(db: Db, sent: { collection: DocCollection; docs: Doc[] }[], by: string) {
  const out = { taken: 0, same: 0, newer_here: [] as { path: string; data: Record<string, unknown> }[] };
  await db.$transaction(async (tx) => {
    for (const { collection, docs } of sent) {
      const here = new Map((await tx.legalDoc.findMany({ where: { collection } })).map((r) => [r.docId, r]));
      for (const d of docs) {
        if (!ID.test(d.id)) continue;
        const mine = here.get(d.id);
        here.delete(d.id);
        const theirs = stamp(d.data), ours = mine ? Number(mine.at) : -1;
        if (mine && ours > theirs) out.newer_here.push({ path: `${collection}/${d.id}`, data: mine.data as Record<string, unknown> });
        else if (mine && canon(mine.data) === canon(d.data)) out.same++;
        else {
          const row = { data: d.data as Prisma.InputJsonValue, at: BigInt(theirs), updatedBy: by };
          await tx.legalDoc.upsert({ where: { collection_docId: { collection, docId: d.id } }, create: { collection, docId: d.id, ...row }, update: row });
          out.taken++;
        }
      }
      for (const [id, r] of here) out.newer_here.push({ path: `${collection}/${id}`, data: r.data as Record<string, unknown> });
    }
  }, { timeout: 120_000 });
  return out;
}

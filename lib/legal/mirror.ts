// Keeps this app's Legal module a copy of the MD's Legal app on claude.ai, which stays the main one (MD, 22-Dec-26:
// "keep both in parallel"). Claude sends the whole export through the MCP tool legal_mirror; every subject and card
// is made the same as there, by ext_id (an exact copy, MD 22-Dec-26): lines and notes as there, and a subject, card or
// note that came from there and is no longer there is removed. Records made only in this app (no ext_id) are left alone.
import type { PrismaClient } from "../generated/prisma/client.ts";
import { cardRow, subjectRow, type LegalExport } from "./import.ts";
import { NOTE_KINDS } from "./rules.ts";

export const MIRRORED_AT = "legal:mirroredAt";

type Rec = Record<string, unknown>;
const list = (v: unknown) => (Array.isArray(v) ? (v as Rec[]) : []);
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

/** The subject's case notes with its short brief on top. */
const subjectData = (d: Rec & { id: string }) => {
  const row = subjectRow(d), brief = str(d.brief);
  return { ...row, notes: [brief && `About this subject: ${brief}`, row.notes].filter(Boolean).join("\n\n") || null };
};

async function syncNotes(tx: Pick<PrismaClient, "legalNote">, v: unknown, by: string, owner: { subjectId: bigint } | { cardId: bigint }) {
  const keep = list(v).map((n) => str(n.id)).filter((x): x is string => !!x);
  await tx.legalNote.deleteMany({ where: { ...owner, extId: { not: null, notIn: keep } } });
  for (const n of list(v)) {
    const extId = str(n.id), body = str(n.text);
    if (!extId || !body) continue;
    const kind = (NOTE_KINDS as readonly unknown[]).includes(n.kind) ? String(n.kind) : "Suggestion";
    const reply = str(n.reply);
    const data = { kind, body, reply, replyBy: reply ? "Legal manager" : null, ...owner };
    await tx.legalNote.upsert({ where: { extId }, create: { extId, byEmail: by, at: new Date(Number(n.at) || Date.now()), ...data, replyAt: reply ? new Date() : null }, update: data });
  }
}

/** Adds or updates every subject and card of the export. Cards whose subject is missing are listed, not added. */
export async function mirrorLegal(db: PrismaClient, x: LegalExport, by: string) {
  const out = { subjects_added: 0, subjects_updated: 0, cards_added: 0, cards_updated: 0, cards_removed: 0, subjects_removed: 0, no_subject: [] as string[] };
  await db.$transaction(async (tx) => {
    const ids = new Map<string, bigint>();
    for (const d of x.desks) {
      const data = subjectData(d), had = await tx.legalSubject.findUnique({ where: { extId: d.id }, select: { id: true } });
      const s = had ? await tx.legalSubject.update({ where: { id: had.id }, data, select: { id: true } }) : await tx.legalSubject.create({ data, select: { id: true } });
      out[had ? "subjects_updated" : "subjects_added"]++;
      ids.set(d.id, s.id);
      await syncNotes(tx, d.mdNotes, by, { subjectId: s.id });
    }
    for (const c of x.cards) {
      const subjectId = ids.get(String(c.desk)) ?? (await tx.legalSubject.findUnique({ where: { extId: String(c.desk) }, select: { id: true } }))?.id;
      if (!subjectId) { out.no_subject.push(c.id); continue; }
      const row: Omit<ReturnType<typeof cardRow>, "createdBy"> & { createdBy?: string } = cardRow(c);
      delete row.createdBy;
      // Done there is Done here; the closing proof is required here, so a card closed there without one says so.
      if (c.status === "Done") Object.assign(row, { status: "Done", proof: row.proof ?? "Closed in the Legal app on claude.ai" });
      const had = await tx.legalCard.findUnique({ where: { extId: c.id }, select: { id: true } });
      const card = had
        ? await tx.legalCard.update({ where: { id: had.id }, data: { ...row, subjectId }, select: { id: true } })
        : await tx.legalCard.create({ data: { ...row, subjectId, createdBy: "mirror" }, select: { id: true } });
      out[had ? "cards_updated" : "cards_added"]++;
      await tx.legalInfo.deleteMany({ where: { cardId: card.id } });
      const info = list(c.info).filter((i) => str(i.what)).map((i) => ({ cardId: card.id, what: str(i.what)!, fromWhom: str(i.from), got: i.got === true }));
      if (info.length) await tx.legalInfo.createMany({ data: info });
      await syncNotes(tx, c.mdNotes, by, { cardId: card.id });
    }
    const cardIds = x.cards.map((c) => c.id), deskIds = x.desks.map((d) => d.id);
    out.cards_removed = (await tx.legalCard.deleteMany({ where: { extId: { not: null, notIn: cardIds } } })).count;
    out.subjects_removed = (await tx.legalSubject.deleteMany({ where: { extId: { not: null, notIn: deskIds }, cards: { none: {} } } })).count;
    const at = new Date().toISOString();
    await tx.setting.upsert({ where: { key: MIRRORED_AT }, create: { key: MIRRORED_AT, value: at, updatedBy: by }, update: { value: at, updatedBy: by } });
  }, { timeout: 120_000 });
  return out;
}

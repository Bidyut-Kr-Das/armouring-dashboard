// Moves the subjects, cards and suggestions of the MD's Legal app (claude.ai) into this app once (npm run import:legal).
// Input: a JSON file { desks: [{ id, ...fields }], cards: [{ id, ...fields }] } exported from it, kept outside the repository
// and deleted after the import. A record already here (same ext_id) is left as it is, so nothing edited here is overwritten.
import type { PrismaClient } from "../generated/prisma/client.ts";
import { CARD_STATUSES, isDay, NOTE_KINDS } from "./rules.ts";

type Rec = Record<string, unknown> & { id: string };
export type LegalExport = { desks: Rec[]; cards: Rec[] };

const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
const date = (v: unknown) => (typeof v === "string" && isDay(v) ? new Date(`${v}T00:00:00Z`) : null);
const list = (v: unknown) => (Array.isArray(v) ? (v as Record<string, unknown>[]) : []);

/** The case notes: each heading with its points under it. */
export const notesText = (sections: unknown) =>
  list(sections).map((s) => [str(s.h), ...list(s.points).map((p) => `- ${String(p)}`)].filter(Boolean).join("\n")).join("\n\n") || null;

const notes = (v: unknown, by: string) =>
  list(v).filter((n) => str(n.text) && str(n.id)).map((n) => ({
    extId: String(n.id), kind: (NOTE_KINDS as readonly unknown[]).includes(n.kind) ? String(n.kind) : "Suggestion", body: str(n.text)!, byEmail: by, at: new Date(Number(n.at) || Date.now()),
    ...(str(n.reply) && { reply: str(n.reply), replyBy: "Legal manager", replyAt: new Date() }),
  }));

export const subjectRow = (d: Rec) => ({
  extId: d.id, name: str(d.name) ?? d.id, court: str(d.court), protection: str(d.stay), nextDate: date(d.nextDate), nextFor: str(d.nextFor), nextUnknown: d.nextUnknown === true && !date(d.nextDate),
  counsel: str(d.counsel), notes: notesText(d.sections), sort: Math.round((Number(d.order) || 10) * 10),
});

export function cardRow(c: Rec) {
  const status = (CARD_STATUSES as readonly unknown[]).includes(c.status) ? String(c.status) : "To do";
  const proof = str(c.proof);
  return {
    extId: c.id, title: str(c.title) ?? c.id, due: date(c.due), status: status === "Done" && !proof ? "To do" : status, suggested: c.suggested === true, dropped: c.dropped === true, // closed only with proof
    mdAction: str(c.mdAction), managerAction: str(c.mgrAction), latest: [str(c.latest), str(c.meetingNote) && `From meetings: ${str(c.meetingNote)}`].filter(Boolean).join("\n") || null,
    why: str(c.why), source: str(c.source), proof, createdBy: "import",
  };
}

/** Counts what was added and what was already here. `by`: whose suggestions they are (the MD's sign-in address). */
export async function importLegal(db: PrismaClient, x: LegalExport, by: string, dry = false) {
  const out = { subjects: 0, cards: 0, already: 0, noSubject: [] as string[] };
  await db.$transaction(async (tx) => {
    for (const d of x.desks) {
      if (await tx.legalSubject.count({ where: { extId: d.id } })) { out.already++; continue; }
      out.subjects++;
      if (!dry) await tx.legalSubject.create({ data: { ...subjectRow(d), mdNotes: { create: notes(d.mdNotes, by) } } });
    }
    for (const c of x.cards) {
      if (await tx.legalCard.count({ where: { extId: c.id } })) { out.already++; continue; }
      const subject = await tx.legalSubject.findUnique({ where: { extId: String(c.desk) }, select: { id: true } });
      if (!subject && !(dry && x.desks.some((d) => d.id === c.desk))) { out.noSubject.push(c.id); continue; }
      out.cards++;
      if (dry || !subject) continue;
      await tx.legalCard.create({
        data: {
          ...cardRow(c), subjectId: subject.id, mdNotes: { create: notes(c.mdNotes, by) },
          info: { create: list(c.info).filter((i) => str(i.what)).map((i) => ({ what: str(i.what)!, fromWhom: str(i.from), got: i.got === true })) },
        },
      });
    }
  }, { timeout: 60_000 });
  return out;
}

// Legal (MD, 21-Dec-26): every read and write of the legal desk, checked here against the reader (lib/legal/rules.ts), so the
// page actions, the import and later the Claude connection all keep the same rules. A write answers an error, or null.
import { z } from "zod";
import type { PrismaClient } from "../generated/prisma/client.ts";
import { canRead } from "../access/pages.ts";
import { infoLines, isDay, LEGAL, mayApprove, mayEdit, needsApproval, NOTE_KINDS, OPEN_STATUSES, type LegalUser } from "./rules.ts";

type Db = PrismaClient;
export type Answer = string | null;
const NO_EDIT = "You may not change Legal.";
const NO_APPROVE = "Only the MD approves or rejects a card.";
const GONE = "This is no longer there. Reload the page.";

const id = (v: string) => (/^\d{1,18}$/.test(v) ? BigInt(v) : null);
/** A row's id, or one no row has: an id that is not a number finds nothing. */
const row = (v: string) => id(v) ?? BigInt(-1);
const text = (max: number) => z.string().trim().max(max).transform((v) => v || null);
const day = z.string().trim().refine((v) => v === "" || isDay(v), "Choose a real date.").transform((v) => (v ? new Date(`${v}T00:00:00Z`) : null));
const who = (u: LegalUser) => u?.email ?? u?.name ?? "unknown";
const why = (e: z.ZodError) => { const i = e.issues[0]; return i?.code === "too_big" ? "That is too long." : (i?.message ?? "Check the form."); };

const Subject = z.object({
  name: z.string().trim().min(1, "Write the subject's name.").max(120),
  court: text(300), protection: text(1000), nextDate: day, nextFor: text(300), nextUnknown: z.boolean(), counsel: text(300), notes: text(20_000),
});
export type SubjectForm = z.input<typeof Subject>;

const Card = z.object({
  subjectId: z.string().regex(/^\d{1,18}$/, "Choose a subject."),
  title: z.string().trim().min(1, "Write the action.").max(300),
  due: day, status: z.enum(OPEN_STATUSES as [string, ...string[]], "Choose a status."),
  mdAction: text(2000), managerAction: text(4000), latest: text(4000), why: text(2000), info: z.string().max(6000),
});
export type CardForm = z.input<typeof Card>;

/** Adds a subject (`at` null) or changes one. */
export async function saveSubject(db: Db, user: LegalUser, at: string | null, form: SubjectForm): Promise<Answer> {
  if (!mayEdit(user)) return NO_EDIT;
  const p = Subject.safeParse(form);
  if (!p.success) return why(p.error);
  // a known date answers the question
  const data = { ...p.data, nextUnknown: p.data.nextUnknown && !p.data.nextDate };
  if (at === null) {
    await db.legalSubject.create({ data });
    return null;
  }
  const { count } = await db.legalSubject.updateMany({ where: { id: row(at) }, data });
  return count ? null : GONE;
}

/** Adds a card (`at` null) or changes one. A card added by anyone but the MD waits for his approval. */
export async function saveCard(db: Db, user: LegalUser, at: string | null, form: CardForm): Promise<Answer> {
  if (!mayEdit(user)) return NO_EDIT;
  const p = Card.safeParse(form);
  if (!p.success) return why(p.error);
  const { info, subjectId, ...rest } = p.data;
  const lines = infoLines(info);
  if (lines.some((l) => l.what.length > 500)) return "That is too long.";
  const data = { ...rest, subjectId: BigInt(subjectId) };
  return db.$transaction(async (tx) => {
    if (!(await tx.legalSubject.findUnique({ where: { id: data.subjectId }, select: { id: true } }))) return "Choose a subject.";
    if (at === null) {
      await tx.legalCard.create({ data: { ...data, suggested: !mayApprove(user), source: mayApprove(user) ? null : "Added by Legal", createdBy: who(user), info: { create: lines } } });
      return null;
    }
    const old = await tx.legalCard.findUnique({ where: { id: row(at) }, select: { id: true, status: true, info: true } });
    if (!old) return GONE;
    if (old.status === "Done") return "This card is closed. Reopen it first.";
    await tx.legalCard.update({ where: { id: old.id }, data });
    // a line that stays keeps its tick; only lines taken out go, only new lines are added
    const same = (a: { what: string; fromWhom: string | null }) => (b: { what: string; fromWhom: string | null }) => a.what === b.what && a.fromWhom === b.fromWhom;
    await tx.legalInfo.deleteMany({ where: { id: { in: old.info.filter((i) => !lines.some(same(i))).map((i) => i.id) } } });
    await tx.legalInfo.createMany({ data: lines.filter((l) => !old.info.some(same(l))).map((l) => ({ ...l, cardId: old.id })) });
    return null;
  });
}

/** The MD's decision on a card that waits for him. A rejected card is kept, not shown. */
export async function decideCard(db: Db, user: LegalUser, at: string, yes: boolean): Promise<Answer> {
  if (!mayApprove(user)) return NO_APPROVE;
  const c = await db.legalCard.findUnique({ where: { id: row(at) } });
  if (!c) return GONE;
  if (!needsApproval(c)) return "This card is not waiting for approval.";
  await db.legalCard.update({
    where: { id: c.id },
    data: yes ? { suggested: false, status: c.status === "Waiting for approval" ? "To do" : c.status, approvedBy: who(user), approvedAt: new Date() } : { dropped: true, approvedBy: who(user), approvedAt: new Date() },
  });
  return null;
}

/** Closes a card with its proof (order, filing number, mail or link), or opens it again (`proof` null). */
export async function closeCard(db: Db, user: LegalUser, at: string, proof: string | null): Promise<Answer> {
  if (!mayEdit(user)) return NO_EDIT;
  const c = await db.legalCard.findUnique({ where: { id: row(at) } });
  if (!c || c.dropped) return GONE;
  if (proof === null) {
    if (c.status !== "Done") return null;
    await db.legalCard.update({ where: { id: c.id }, data: { status: "To do", doneBy: null, doneAt: null } });
    return null;
  }
  const words = proof.trim();
  if (!words) return "Write the proof: an order, a filing number, a mail or a link.";
  if (words.length > 2000) return "That is too long.";
  if (needsApproval(c) && !mayApprove(user)) return "This card is waiting for the MD's approval, so it cannot be closed yet.";
  await db.legalCard.update({ where: { id: c.id }, data: { status: "Done", suggested: false, proof: words, doneBy: who(user), doneAt: new Date() } });
  return null;
}

/** Ticks a paper as received, or not. */
export async function setInfo(db: Db, user: LegalUser, at: string, got: boolean): Promise<Answer> {
  if (!mayEdit(user)) return NO_EDIT;
  const { count } = await db.legalInfo.updateMany({ where: { id: row(at) }, data: { got, gotBy: got ? who(user) : null, gotAt: got ? new Date() : null } });
  return count ? null : GONE;
}

export type On = { card: string } | { subject: string };
/** A suggestion or an instruction to the legal manager, on a card or on a subject. */
export async function addNote(db: Db, user: LegalUser, on: On, kind: string, body: string): Promise<Answer> {
  if (!mayEdit(user)) return NO_EDIT;
  const words = body.trim();
  if (!(NOTE_KINDS as readonly string[]).includes(kind)) return "Choose Suggestion or Instruction.";
  if (!words) return "Write your suggestion first.";
  if (words.length > 4000) return "That is too long.";
  const cardId = "card" in on ? id(on.card) : null, subjectId = "subject" in on ? id(on.subject) : null;
  const there = cardId ? await db.legalCard.count({ where: { id: cardId } }) : subjectId ? await db.legalSubject.count({ where: { id: subjectId } }) : 0;
  if (!there) return GONE;
  await db.legalNote.create({ data: { cardId, subjectId, kind, body: words, byEmail: who(user), byName: user?.name ?? null } });
  return null;
}

/** The answer under a suggestion. An answer already given is not replaced. */
export async function answerNote(db: Db, user: LegalUser, at: string, reply: string): Promise<Answer> {
  if (!mayEdit(user)) return NO_EDIT;
  const words = reply.trim();
  if (!words) return "Write the answer first.";
  if (words.length > 4000) return "That is too long.";
  const { count } = await db.legalNote.updateMany({ where: { id: row(at), reply: null }, data: { reply: words, replyBy: user?.name ?? who(user), replyAt: new Date() } });
  return count ? null : "This already has an answer. Reload the page.";
}

/** Takes back one's own suggestion, while nobody has answered it. */
export async function removeNote(db: Db, user: LegalUser, at: string): Promise<Answer> {
  if (!mayEdit(user)) return NO_EDIT;
  const { count } = await db.legalNote.deleteMany({ where: { id: row(at), reply: null, byEmail: who(user) } });
  return count ? null : "Only your own suggestion, not yet answered, can be removed.";
}

const isoDay = (d: Date | null) => d?.toISOString().slice(0, 10) ?? null;
type NoteRow = { id: bigint; kind: string; body: string; byEmail: string; byName: string | null; at: Date; reply: string | null; replyBy: string | null; replyAt: Date | null };
const noteOut = (user: LegalUser) => (n: NoteRow) => ({
  id: String(n.id), kind: n.kind, body: n.body, by: n.byName ?? n.byEmail, at: n.at.toISOString(), reply: n.reply, replyBy: n.replyBy, replyAt: n.replyAt?.toISOString() ?? null,
  mine: n.byEmail === who(user),
});
export type NoteView = ReturnType<ReturnType<typeof noteOut>>;

/** One card with all it shows, or null when it is not the reader's to see. */
export async function cardView(db: Db, user: LegalUser, at: string) {
  const at_ = id(at);
  if (!canRead(user, LEGAL) || at_ === null) return null;
  const c = await db.legalCard.findUnique({ where: { id: at_ }, include: { subject: { select: { name: true } }, info: { orderBy: { id: "asc" } }, mdNotes: { orderBy: { at: "asc" } } } });
  if (!c) return null;
  return {
    id: String(c.id), subjectId: String(c.subjectId), subject: c.subject.name, title: c.title, due: isoDay(c.due), status: c.status, suggested: c.suggested, dropped: c.dropped,
    needsApproval: needsApproval(c), mdAction: c.mdAction, managerAction: c.managerAction, latest: c.latest, why: c.why, source: c.source, proof: c.proof, attachments: c.attachments,
    approved: c.approvedAt && !c.dropped ? { by: c.approvedBy, at: c.approvedAt.toISOString() } : null,
    info: c.info.map((i) => ({ id: String(i.id), what: i.what, fromWhom: i.fromWhom, got: i.got })), notes: c.mdNotes.map(noteOut(user)),
  };
}
export type CardView = NonNullable<Awaited<ReturnType<typeof cardView>>>;

export async function subjectView(db: Db, user: LegalUser, at: string) {
  const at_ = id(at);
  if (!canRead(user, LEGAL) || at_ === null) return null;
  const s = await db.legalSubject.findUnique({ where: { id: at_ }, include: { mdNotes: { orderBy: { at: "asc" } } } });
  if (!s) return null;
  return {
    id: String(s.id), name: s.name, court: s.court, protection: s.protection, nextDate: isoDay(s.nextDate), nextFor: s.nextFor, nextUnknown: s.nextUnknown, counsel: s.counsel, notes: s.notes,
    mdNotes: s.mdNotes.map(noteOut(user)),
  };
}
export type SubjectView = NonNullable<Awaited<ReturnType<typeof subjectView>>>;

/** Every subject's id and name, for the card form. */
export async function subjectChoices(db: Db, user: LegalUser): Promise<{ id: string; name: string }[]> {
  if (!canRead(user, LEGAL)) return [];
  return (await db.legalSubject.findMany({ select: { id: true, name: true }, orderBy: [{ sort: "asc" }, { id: "asc" }] })).map((s) => ({ id: String(s.id), name: s.name }));
}

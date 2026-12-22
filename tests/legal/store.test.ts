import { beforeEach, describe, expect, it } from "vitest";
import type { CardForm, SubjectForm } from "../../lib/legal/store.ts";

// Needs a Postgres of its own with the migrations applied: it empties the legal_ tables, so it only runs on this computer's.
//   LEGAL_TEST_DATABASE_URL=postgresql://...@127.0.0.1:5432/x npx vitest run tests/legal
const URL_ = process.env.LEGAL_TEST_DATABASE_URL ?? "";
const local = /@(localhost|127\.0\.0\.1)[:/]/.test(URL_);
if (local) process.env.DATABASE_URL = URL_;

describe.skipIf(!local)("legal desk", async () => {
  if (!local) return;
  const { db } = await import("../../lib/db.ts");
  const S = await import("../../lib/legal/store.ts");
  const { importLegal } = await import("../../lib/legal/import.ts");
  const { fetchRows } = await import("../../lib/tables/query.ts");
  const { defaultParams } = await import("../../lib/tables/params.ts");
  const { LEGAL_TABLES } = await import("../../lib/tables/defs-legal.ts");

  const md = { email: "md@example.test", name: "MD", role: "director", pages: { "/legal": "write" } } as const;
  const staff = { email: "legal@example.test", name: "Legal", role: "user", pages: { "/legal": "write" } } as const;
  const reader = { email: "r@example.test", role: "user", pages: { "/legal": "read" } } as const;
  const other = { email: "o@example.test", role: "admin", pages: { "/hr": "write" } } as const;
  const subject: SubjectForm = { name: "Party A", court: "", protection: "", nextDate: "", nextFor: "", nextUnknown: true, counsel: "", notes: "" };
  const card = (subjectId: string, o: Partial<CardForm> = {}): CardForm => ({ subjectId, title: "File the reply", due: "2027-01-10", status: "To do", mdAction: "", managerAction: "", latest: "", why: "", info: "Order | Name\nFee", ...o });
  const lastCard = async () => String((await db.legalCard.findFirstOrThrow({ orderBy: { id: "desc" } })).id);
  let sid = "";

  beforeEach(async () => {
    await db.legalCard.deleteMany();
    await db.legalSubject.deleteMany();
    expect(await S.saveSubject(db, md, null, subject)).toBeNull();
    sid = String((await db.legalSubject.findFirstOrThrow()).id);
  });

  it("refuses everyone not given Legal, and a reader's changes", async () => {
    for (const u of [null, other, reader]) {
      expect(await S.saveSubject(db, u, null, subject)).toMatch(/may not/);
      expect(await S.saveCard(db, u, null, card(sid))).toMatch(/may not/);
      expect(await S.addNote(db, u, { subject: sid }, "Suggestion", "x")).toMatch(/may not/);
    }
    await S.saveCard(db, md, null, card(sid));
    const id = await lastCard();
    expect([await S.cardView(db, other, id), await S.subjectView(db, null, sid), await S.subjectChoices(db, other)]).toEqual([null, null, []]);
    expect((await S.cardView(db, reader, id))?.title).toBe("File the reply");
  });

  it("a card added by Legal waits for the MD, who alone decides", async () => {
    expect(await S.saveCard(db, staff, null, card(sid))).toBeNull();
    const id = await lastCard();
    expect((await S.cardView(db, md, id))?.needsApproval).toBe(true);
    expect(await S.decideCard(db, staff, id, true)).toMatch(/Only the MD/);
    expect(await S.closeCard(db, staff, id, "Order dated")).toMatch(/waiting for the MD/);
    expect(await S.decideCard(db, md, id, true)).toBeNull();
    expect(await S.cardView(db, md, id)).toMatchObject({ needsApproval: false, approved: { by: "md@example.test" } });
    expect(await S.decideCard(db, md, id, true)).toMatch(/not waiting/);
  });

  it("the MD's own card needs no approval; a rejected card leaves the list but is kept", async () => {
    await S.saveCard(db, md, null, card(sid));
    expect((await S.cardView(db, md, await lastCard()))?.needsApproval).toBe(false);
    await S.saveCard(db, staff, null, card(sid, { title: "Second" }));
    await S.decideCard(db, md, await lastCard(), false);
    const def = LEGAL_TABLES["legal-cards"];
    const r = await fetchRows(def, defaultParams(def, "LEGAL", ""), { client: db, since: new Date() });
    expect(r.rows.map((x) => x.title)).toEqual(["File the reply"]);
    expect(await db.legalCard.count()).toBe(2);
  });

  it("closes only with proof, and can be reopened", async () => {
    await S.saveCard(db, md, null, card(sid));
    const id = await lastCard();
    expect(await S.closeCard(db, staff, id, "  ")).toMatch(/proof/);
    expect(await S.closeCard(db, staff, id, "Filing no. 1")).toBeNull();
    expect(await S.saveCard(db, staff, id, card(sid))).toMatch(/closed/);
    expect(await S.closeCard(db, staff, id, null)).toBeNull();
    expect((await S.cardView(db, md, id))?.status).toBe("To do");
    await expect(db.legalCard.update({ where: { id: BigInt(id) }, data: { status: "Done", proof: null } })).rejects.toThrow();
  });

  it("an edit keeps the ticks of the lines that stay", async () => {
    await S.saveCard(db, md, null, card(sid));
    const id = await lastCard();
    const first = (await S.cardView(db, md, id))!.info[0];
    expect(await S.setInfo(db, staff, first.id, true)).toBeNull();
    expect(await S.saveCard(db, staff, id, card(sid, { info: "Order | Name\nNew paper" }))).toBeNull();
    expect((await S.cardView(db, md, id))!.info.map((i) => [i.what, i.got])).toEqual([["Order", true], ["New paper", false]]);
  });

  it("a suggestion gets one answer; only its writer takes it back, unanswered", async () => {
    await S.addNote(db, md, { subject: sid }, "Instruction", "Check the date");
    const n = (await S.subjectView(db, md, sid))!.mdNotes[0];
    expect(n).toMatchObject({ kind: "Instruction", mine: true, reply: null });
    expect(await S.removeNote(db, staff, n.id)).toMatch(/Only your own/);
    expect(await S.answerNote(db, staff, n.id, "Checked")).toBeNull();
    expect(await S.answerNote(db, staff, n.id, "Again")).toMatch(/already/);
    expect(await S.removeNote(db, md, n.id)).toMatch(/not yet answered/);
    expect(await S.addNote(db, md, { card: "999999" }, "Suggestion", "x")).toMatch(/no longer/);
  });

  it("refuses bad input", async () => {
    expect(await S.saveSubject(db, md, null, { ...subject, name: " " })).toMatch(/name/);
    expect(await S.saveCard(db, md, null, card(sid, { due: "2027-02-30" }))).toMatch(/real date/);
    expect(await S.saveCard(db, md, null, card(sid, { status: "Done" }))).toMatch(/status/);
    expect(await S.saveCard(db, md, null, card("999999"))).toBe("Choose a subject.");
    expect(await S.saveCard(db, md, "abc", card(sid))).toMatch(/no longer/);
  });

  it("imports once, and leaves what is here", async () => {
    const x = { desks: [{ id: "a", name: "Party B", order: 1, mdNotes: [{ id: "n1", kind: "Suggestion", text: "Look", at: 1, reply: "Done" }] }], cards: [{ id: "c1", desk: "a", title: "One", info: [{ what: "Copy", from: "X", got: true }] }, { id: "c2", desk: "gone", title: "Two" }] };
    expect(await importLegal(db, x, "md@example.test", true)).toMatchObject({ subjects: 1, cards: 1, already: 0, noSubject: ["c2"] });
    expect(await db.legalSubject.count()).toBe(1);
    await importLegal(db, x, "md@example.test");
    expect(await importLegal(db, x, "md@example.test")).toMatchObject({ subjects: 0, cards: 0, already: 2 });
    const def = LEGAL_TABLES["legal-subjects"];
    const r = await fetchRows(def, defaultParams(def, "LEGAL", ""), { client: db, since: new Date() });
    expect(r.rows.map((s) => [s.name, s.open])).toEqual([["Party B", 1], ["Party A", 0]]);
  });
});

describe.skipIf(!local)("legal mirror (exact copy of the Claude Legal app)", async () => {
  if (!local) return;
  const { db } = await import("../../lib/db.ts");
  const { mirrorLegal } = await import("../../lib/legal/mirror.ts");
  const desk = (o = {}) => ({ id: "pspcl", name: "PSPCL", brief: "Two drums.", court: "", stay: "", order: 1, sections: [{ h: "Facts", points: ["A"] }], mdNotes: [{ id: "n1", kind: "Suggestion", text: "Check mail", at: 1, reply: "" }], ...o });
  const card = (o = {}) => ({ id: "c1", desk: "pspcl", title: "Reply", status: "To do", due: "2026-12-22", info: [{ what: "Memo", from: "Legal", got: false }], mdNotes: [], ...o });

  beforeEach(async () => {
    await db.legalCard.deleteMany();
    await db.legalSubject.deleteMany();
  });

  it("adds, updates to match, and removes what is gone there", async () => {
    let r = await mirrorLegal(db, { desks: [desk()], cards: [card(), card({ id: "c2", title: "Two" })] }, "MCP md");
    expect(r).toMatchObject({ subjects_added: 1, cards_added: 2 });
    const s = await db.legalSubject.findUniqueOrThrow({ where: { extId: "pspcl" }, include: { mdNotes: true } });
    expect(s.notes).toContain("About this subject: Two drums.");
    expect(s.mdNotes).toHaveLength(1);

    r = await mirrorLegal(db, { desks: [desk({ mdNotes: [{ id: "n1", kind: "Suggestion", text: "Check mail", at: 1, reply: "Done" }] })], cards: [card({ title: "Reply sent", status: "Done", info: [{ what: "Memo", from: "Legal", got: true }] })] }, "MCP md");
    expect(r).toMatchObject({ subjects_updated: 1, cards_updated: 1, cards_removed: 1 });
    const c = await db.legalCard.findUniqueOrThrow({ where: { extId: "c1" }, include: { info: true } });
    expect(c).toMatchObject({ title: "Reply sent", status: "Done" });
    expect(c.proof).toBeTruthy();
    expect(c.info.map((i) => i.got)).toEqual([true]);
    expect((await db.legalNote.findUniqueOrThrow({ where: { extId: "n1" } })).reply).toBe("Done");

    // A card made only in this app stays.
    const own = await db.legalCard.create({ data: { subjectId: s.id, title: "Own", createdBy: "x" } });
    await mirrorLegal(db, { desks: [desk({ mdNotes: [] })], cards: [card()] }, "MCP md");
    expect(await db.legalCard.count({ where: { id: own.id } })).toBe(1);
    expect(await db.legalNote.count({ where: { extId: "n1" } })).toBe(0);
    expect((await db.setting.findUniqueOrThrow({ where: { key: "legal:mirroredAt" } })).value).toBeTruthy();
  });
});

describe.skipIf(!local)("legal desk records (copy of the Legal app's own records)", async () => {
  if (!local) return;
  const { db } = await import("../../lib/db.ts");
  const D = await import("../../lib/legal/docs.ts");

  beforeEach(async () => {
    await db.legalDoc.deleteMany();
  });

  it("takes the Legal app's records, keeps changes made here and sends them back", async () => {
    const card = { id: "c1", data: { title: "Reply", desk: "pspcl", updatedAt: 1000 } };
    let r = await D.syncDocs(db, [{ collection: "cards", docs: [card] }, { collection: "desks", docs: [{ id: "pspcl", data: { name: "PSPCL" } }] }], "MCP md");
    expect(r).toMatchObject({ taken: 2, same: 0, newer_here: [] });
    expect((await D.syncDocs(db, [{ collection: "cards", docs: [card] }], "MCP md")).same).toBe(1);

    await D.writeDoc(db, "cards/c1", "update", { status: "Done", latest: { __delete__: true } }, "md@example.test");
    const [here] = await D.listDocs(db, "cards");
    expect(here.data).toMatchObject({ title: "Reply", status: "Done" });
    expect(here.data.updatedAt as number).toBeGreaterThan(1000);

    r = await D.syncDocs(db, [{ collection: "cards", docs: [card] }], "MCP md");
    expect(r.taken).toBe(0);
    expect(r.newer_here.map((x) => x.path)).toEqual(["cards/c1"]);

    await expect(D.writeDoc(db, "users/1", "set", { a: 1 }, "x")).rejects.toThrow();
    await expect(D.writeDoc(db, "cards/none", "update", { a: 1 }, "x")).rejects.toThrow();
  });
});

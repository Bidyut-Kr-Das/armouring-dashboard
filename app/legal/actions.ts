"use server";

import { auth } from "@/auth";
import { logUsage } from "@/lib/access/usage-log";
import { changed } from "@/lib/cached";
import { db } from "@/lib/db";
import type { LegalUser } from "@/lib/legal/rules";
import * as store from "@/lib/legal/store";

// The legal desk's actions (MD, 21-Dec-26). The rules and who may do what are in lib/legal/store.ts. The usage log keeps who
// did what and on which row, never the words: that log is read by people who are not given Legal.

async function run(what: string, field: string, act: (user: LegalUser) => Promise<store.Answer>): Promise<store.Answer> {
  const user = (await auth())?.user;
  const error = await act(user);
  if (error) return error;
  await logUsage(user, { kind: "edit", screen: "/legal", what, field });
  changed();
  return null;
}
const me = async () => (await auth())?.user;

export const saveSubject = async (id: string | null, form: store.SubjectForm) => run(id ? `subject:${id}` : "subject:new", "details", (u) => store.saveSubject(db, u, id, form));
export const saveCard = async (id: string | null, form: store.CardForm) => run(id ? `card:${id}` : "card:new", "details", (u) => store.saveCard(db, u, id, form));
export const decideCard = async (id: string, yes: boolean) => run(`card:${id}`, yes ? "approved" : "rejected", (u) => store.decideCard(db, u, id, yes));
export const closeCard = async (id: string, proof: string | null) => run(`card:${id}`, proof === null ? "reopened" : "closed", (u) => store.closeCard(db, u, id, proof));
export const setInfo = async (id: string, got: boolean) => run(`info:${id}`, got ? "received" : "not received", (u) => store.setInfo(db, u, id, got));
export const addNote = async (on: store.On, kind: string, body: string) => run("card" in on ? `card:${on.card}` : `subject:${on.subject}`, "suggestion", (u) => store.addNote(db, u, on, kind, body));
export const answerNote = async (id: string, reply: string) => run(`note:${id}`, "answer", (u) => store.answerNote(db, u, id, reply));
export const removeNote = async (id: string) => run(`note:${id}`, "removed", (u) => store.removeNote(db, u, id));

export const readCard = async (id: string) => store.cardView(db, await me(), id);
export const readSubject = async (id: string) => store.subjectView(db, await me(), id);

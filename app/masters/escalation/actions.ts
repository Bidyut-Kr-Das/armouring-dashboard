"use server";

// Masters > Escalation matrix (user, 23-Dec-26): a root master. A person is a name linked to an app user (only users are
// maintained: the person's mail and WhatsApp number are the user's), with the level they stand at in each section that
// escalates (lib/escalation/matrix.ts). The admin and the developers only. Each change is in the usage log.
import { randomUUID } from "node:crypto";
import { auth } from "@/auth";
import { fullAccess } from "@/lib/access/roles";
import { logUsage } from "@/lib/access/usage-log";
import { changed } from "@/lib/cached";
import { dbFor } from "@/lib/db";
import { loadMatrix, MATRIX_SETTING, placesOf, withoutPerson, withPerson, type Matrix } from "@/lib/escalation/matrix";
import { NOTIFY_MODES, NOTIFY_SETTING, type Notify } from "@/lib/escalation/notify";
import { loadNotify } from "@/lib/escalation/send";

/** `level`: "" = not in that section, else "1", "2", …; `afterDays` as typed. */
export type PersonForm = { id: string | null; name: string; userId: string; steps: { section: string; level: string; afterDays: string }[] };

const SCREEN = "/masters/escalation";
const REFUSED = "Only the admin and the developers can change this master.";
const editor = async () => {
  const user = (await auth())?.user;
  return user?.email && fullAccess(user.role) ? user : null;
};
const store = (m: Matrix, by: string) =>
  dbFor("kgp").setting.upsert({ where: { key: MATRIX_SETTING }, create: { key: MATRIX_SETTING, value: m, description: "Escalation matrix: people and their level per section (Masters)", updatedBy: by }, update: { value: m, updatedBy: by } });
/** A person as the log keeps them. */
const said = (m: Matrix, id: string) => {
  const p = m.people.find((x) => x.id === id);
  return p ? `${p.name}; user ${p.userId ?? "not linked"}; ${placesOf(m, id).map((x) => `${x.key} level ${x.level} after ${x.afterDays} days`).join(", ") || "in no section"}` : "";
};

/** Adds a person or changes one: their name, their user, and their level and days in each section. */
export async function savePerson(f: PersonForm): Promise<string | null> {
  const me = await editor();
  if (!me) return REFUSED;
  const userId = String(f.userId ?? "").trim() || null;
  if (userId && !(await dbFor("kgp").user.findUnique({ where: { id: userId }, select: { id: true } }))) return "That user is no longer there. Reload the page.";
  const old = await loadMatrix();
  const id = f.id ?? randomUUID().slice(0, 8);
  const steps = (f.steps ?? []).map((s) => ({ section: String(s.section), level: String(s.level ?? "") === "" ? null : Number(s.level), afterDays: String(s.afterDays ?? "").trim() === "" ? NaN : Number(s.afterDays) }));
  const next = withPerson(old, { id: f.id, name: String(f.name ?? "").slice(0, 80), userId, steps }, id);
  if (typeof next === "string") return next;
  await store(next, me.email!);
  await logUsage(me, { kind: "edit", screen: SCREEN, what: `escalation:${id}`, field: f.id ? "person" : "person added", old: said(old, id), new: said(next, id) });
  changed();
  return null;
}

/** Takes a person out of the matrix: they leave every section and the levels after them move up. */
export async function removePerson(id: string): Promise<string | null> {
  const me = await editor();
  if (!me) return REFUSED;
  const old = await loadMatrix();
  if (!old.people.some((p) => p.id === id)) return "This person is no longer in the matrix. Reload the page.";
  await store(withoutPerson(old, id), me.email!);
  await logUsage(me, { kind: "edit", screen: SCREEN, what: `escalation:${id}`, field: "person removed", old: said(old, id), new: "" });
  changed();
  return null;
}

/**
 * The switch of the escalation messages (lib/escalation/notify.ts): off, test (every message to the chosen test user)
 * or on (to the linked users).
 */
export async function saveNotify(f: { mode: string; testUserId: string }): Promise<string | null> {
  const me = await editor();
  if (!me) return REFUSED;
  const mode = NOTIFY_MODES.find((m) => m === f.mode);
  if (!mode) return "Choose off, test or on.";
  const testUserId = String(f.testUserId ?? "").trim() || null;
  if (mode === "test" && !testUserId) return "Choose the test user first.";
  if (testUserId && !(await dbFor("kgp").user.findUnique({ where: { id: testUserId }, select: { id: true } }))) return "That user is no longer there. Reload the page.";
  const old = await loadNotify();
  const next: Notify = { mode, testUserId };
  await dbFor("kgp").setting.upsert({ where: { key: NOTIFY_SETTING }, create: { key: NOTIFY_SETTING, value: next, description: "Escalation messages: off, test or on (Masters > Escalation matrix)", updatedBy: me.email! }, update: { value: next, updatedBy: me.email! } });
  await logUsage(me, { kind: "edit", screen: SCREEN, what: "escalation:sending", field: "mode", old: `${old.mode}${old.testUserId ? `, test user ${old.testUserId}` : ""}`, new: `${mode}${testUserId ? `, test user ${testUserId}` : ""}` });
  changed();
  return null;
}

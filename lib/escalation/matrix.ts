// Escalation matrix (user, 23-Dec-26): a root master, Masters > Escalation matrix (app/masters/escalation), changed by
// the admin and the developers. The people an escalation can go to: a name linked to an app user (only users are
// maintained; a person's mail and WhatsApp number are the user's). Escalation is reused by many sections of the app,
// so the levels are kept per section: the people it goes to, in order (the first is level 1), each with the days after
// which it reaches them. A section is added to ESCALATION_SECTIONS when the app gets it. Pure, except load.

export const MATRIX_SETTING = "escalation_matrix";

/** The sections of the app that escalate; `days` says what a level's days are counted from. */
export const ESCALATION_SECTIONS = [{ key: "drum-po-delivery", label: "Purchase: drum material PO not delivered", days: "days after the PO due date" }] as const;
export type SectionKey = (typeof ESCALATION_SECTIONS)[number]["key"];

export type Person = { id: string; name: string; userId: string | null };
/** A person's place in a section: its position in the section's list is the level. */
export type Step = { personId: string; afterDays: number };
export type Matrix = { people: Person[]; sections: Record<string, Step[]> };
/** One level of a section, as the section's own code reads it (level 1 first). */
export type EscalationLevel = { to: string; afterDays: number; userId: string | null };

/** Until the master is saved: the MD's brief for late drum POs (22-Dec-26), nobody linked to a user yet. */
export const DEFAULT_MATRIX: Matrix = {
  people: [
    { id: "sanjay", name: "Sanjay", userId: null },
    { id: "md", name: "MD", userId: null },
  ],
  sections: { "drum-po-delivery": [{ personId: "sanjay", afterDays: 2 }, { personId: "md", afterDays: 5 }] },
};

/** The stored matrix, checked: a step of a person or a section that is gone is dropped. Nothing stored: the default. */
export function matrixOf(stored: unknown): Matrix {
  const m = stored as Partial<Matrix> | null;
  if (!m || !Array.isArray(m.people)) return DEFAULT_MATRIX;
  const people = m.people.filter((p) => p?.id && p.name).map((p) => ({ id: String(p.id), name: String(p.name), userId: p.userId ?? null }));
  const ids = new Set(people.map((p) => p.id));
  return { people, sections: Object.fromEntries(ESCALATION_SECTIONS.map((s) => [s.key, (m.sections?.[s.key] ?? []).filter((x) => ids.has(x.personId)).map((x) => ({ personId: x.personId, afterDays: Number(x.afterDays) || 0 }))])) };
}

/** A section's levels, level 1 first. */
export const levelsOf = (m: Matrix, section: SectionKey): EscalationLevel[] =>
  (m.sections[section] ?? []).flatMap((s) => {
    const p = m.people.find((x) => x.id === s.personId);
    return p ? [{ to: p.name, afterDays: s.afterDays, userId: p.userId }] : [];
  });

/** `level`: 1 = first; null = not in that section. A section left out of `steps` stays as it is. */
export type PersonInput = { id: string | null; name: string; userId: string | null; steps: { section: string; level: number | null; afterDays: number }[] };

/**
 * The matrix with one person added (`id` null: they get `newId`) or changed, or why it cannot be. In a section the
 * person is put at the level asked; the others keep their order and close up or move down around them. A higher level
 * never has fewer days than the one before it.
 */
export function withPerson(m: Matrix, input: PersonInput, newId: string): Matrix | string {
  const name = input.name.trim();
  if (!name) return "Give the person's name.";
  if (input.id && !m.people.some((p) => p.id === input.id)) return "This person is no longer in the matrix. Reload the page.";
  const id = input.id ?? newId;
  const others = m.people.filter((p) => p.id !== id);
  if (others.some((p) => p.name.toLowerCase() === name.toLowerCase())) return `${name} is already in the matrix.`;
  const linked = input.userId ? others.find((p) => p.userId === input.userId) : undefined;
  if (linked) return `That user is already linked to ${linked.name}.`;
  const me = { id, name, userId: input.userId || null };
  const people = input.id ? m.people.map((p) => (p.id === id ? me : p)) : [...m.people, me];
  const sections = { ...m.sections };
  for (const sec of ESCALATION_SECTIONS) {
    const want = input.steps.find((s) => s.section === sec.key);
    if (!want) continue;
    const list = (m.sections[sec.key] ?? []).filter((s) => s.personId !== id);
    if (want.level !== null) {
      if (!Number.isInteger(want.level) || want.level < 1) return `${sec.label}: choose a level.`;
      if (!Number.isInteger(want.afterDays) || want.afterDays < 0) return `${sec.label}: give the ${sec.days} as a whole number, 0 or more.`;
      list.splice(Math.min(want.level - 1, list.length), 0, { personId: id, afterDays: want.afterDays });
    }
    const who = (s: Step) => people.find((p) => p.id === s.personId)?.name ?? "?";
    const bad = list.findIndex((s, i) => i > 0 && s.afterDays < list[i - 1].afterDays);
    if (bad > 0) return `${sec.label}: level ${bad + 1} (${who(list[bad])}, ${list[bad].afterDays} days) cannot come sooner than level ${bad} (${who(list[bad - 1])}, ${list[bad - 1].afterDays} days). Change the days or the level.`;
    sections[sec.key] = list;
  }
  return { people, sections };
}

/** The matrix without a person: they leave every section, the levels after them move up. */
export const withoutPerson = (m: Matrix, id: string): Matrix => ({
  people: m.people.filter((p) => p.id !== id),
  sections: Object.fromEntries(Object.entries(m.sections).map(([k, list]) => [k, list.filter((s) => s.personId !== id)])),
});

/** Where a person stands, section by section: for the master's list and a person's sheet. */
export const placesOf = (m: Matrix, id: string) =>
  ESCALATION_SECTIONS.flatMap((sec) => {
    const list = m.sections[sec.key] ?? [];
    const i = list.findIndex((s) => s.personId === id);
    return i < 0 ? [] : [{ key: sec.key, label: sec.label, days: sec.days, level: i + 1, of: list.length, afterDays: list[i].afterDays }];
  });

/** The matrix as stored (the default until someone saves the master). */
export async function loadMatrix(): Promise<Matrix> {
  const { dbFor } = await import("../db.ts");
  return matrixOf((await dbFor("kgp").setting.findUnique({ where: { key: MATRIX_SETTING } }))?.value);
}

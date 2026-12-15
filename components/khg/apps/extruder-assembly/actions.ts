"use server";

// Extruder assembly – Save of the bottom sheet (docs/khg-apps-rules.md). Every action goes through khgWrite: the
// signed-in user is checked (admin / director, never a view-only login), the write-set is all or none, rows by key,
// stale check, change log. What is written is planned in lib/khg/links-tracker.ts (pure, tested).
// Relative imports: the tests load this file with the guard mocked (vitest has no "@/" alias).
import { z } from "zod";
import { khgWrite } from "../../../../lib/khg/guard";
import { records, tabOf } from "../../../../lib/khg/live";
import { clearLive, liveTabs } from "../../../../lib/khg/live-read";
import { ACT_COLS, ITEM_COLS, NOTE_COLS, NOTES_TAB, noteThere, planActivity, planItem, planNewNote, planNote } from "../../../../lib/khg/links-tracker";
import { STALE, type WriteResult } from "../../../../lib/khg/write";

const text = z.string().max(5000);
const fields = <K extends string>(cols: Record<K, string>) => z.object(Object.fromEntries(Object.keys(cols).map((k) => [k, text])) as Record<K, typeof text>);
// A UUID only (the client's crypto.randomUUID()): the id goes into the change log line, so it is never free text.
const actionId = z.string().uuid();
const edit = <K extends string>(cols: Record<K, string>) => z.object({ actionId, id: z.string().max(100), shown: fields(cols), next: fields(cols) });
const ActEdit = edit(ACT_COLS), ItemEdit = edit(ITEM_COLS), NoteEdit = edit(NOTE_COLS);
const NoteNew = z.object({ actionId, next: fields(NOTE_COLS) });

const BAD: WriteResult = { ok: false, reason: "refused", message: "The form could not be read – reload the page. Nothing was saved." };

/** Save of an activity card: EXTRUDER 'Tracker', row by Activity ID, only the changed cells. */
export async function saveActivity(input: unknown): Promise<WriteResult> {
  const p = ActEdit.safeParse(input);
  if (!p.success) return BAD;
  return khgWrite({ actionId: p.data.actionId, ops: () => planActivity(p.data.id, p.data.shown, p.data.next) });
}

/** Save of an item card: EXTRUDER 'Items Required', row by Item ID, only the changed cells. */
export async function saveItem(input: unknown): Promise<WriteResult> {
  const p = ItemEdit.safeParse(input);
  if (!p.success) return BAD;
  return khgWrite({ actionId: p.data.actionId, ops: () => planItem(p.data.id, p.data.shown, p.data.next) });
}

/** Save of a discussion note card: EXTRUDER 'Discussion Notes', row by its Note ID, only the changed cells. */
export async function saveNote(input: unknown): Promise<WriteResult> {
  const p = NoteEdit.safeParse(input);
  if (!p.success) return BAD;
  return khgWrite({ actionId: p.data.actionId, ops: () => planNote(p.data.id, p.data.shown, p.data.next) });
}

const freshNotes = async () => {
  clearLive();
  const read = await liveTabs("EXTRUDER", [NOTES_TAB]);
  return read.ok ? records(tabOf(read, NOTES_TAB)) : read.message;
};

/** "+ Add note" → Save: a new Discussion Notes row with the next free id of a fresh read. */
export async function addNote(input: unknown): Promise<WriteResult> {
  const p = NoteNew.safeParse(input);
  if (!p.success) return BAD;
  const r = await khgWrite({
    actionId: p.data.actionId,
    ops: async () => {
      const rows = await freshNotes();
      return typeof rows === "string" ? rows : planNewNote(rows, p.data.next);
    },
  });
  // Nothing written: a repeat of this Save (fine, the note is there) – or someone took the id in the same moment.
  if (r.ok && r.already) {
    const rows = await freshNotes();
    if (typeof rows === "string" || !noteThere(rows, p.data.next)) return { ok: false, reason: "stale", message: STALE };
  }
  return r;
}

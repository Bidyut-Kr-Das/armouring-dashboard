// Extruder assembly – Save of the bottom sheet (lib/khg/links-tracker.ts) through the write engine, on a fake sheet only.
import { withAppend } from "./fake-sheet.ts";
import { describe, expect, it, vi } from "vitest";
import { ACT_COLS, ITEM_COLS, NEEDS_FINISH, NOTE_COLS, TYPED, isSheetDate, isStoredDate, isoToSheet, nextNoteId, noteThere, planActivity, planItem, planNewNote, planNote, toISO, type ActFields, type ItemFields, type NoteFields } from "../../lib/khg/links-tracker.ts";
import { records } from "../../lib/khg/live.ts";
import { runWriteSet, STALE, type SheetIO, type WriteOp } from "../../lib/khg/write.ts";

const LOG_HEAD = ["Date & time", "Tab", "Key", "What changed", "Old", "New"];
function fake(init: Record<string, string[][]>) {
  const data: Record<string, string[][]> = JSON.parse(JSON.stringify({ "CAPGOODS/Dashboard – Change Log": [LOG_HEAD], ...init }));
  const io: SheetIO = withAppend({
    read: async (sheet, tab) => JSON.parse(JSON.stringify(data[`${sheet}/${tab}`] ?? [])),
    write: async (sheet, tab, row, cells) => {
      const t = (data[`${sheet}/${tab}`] ??= []);
      while (t.length <= row) t.push([]);
      for (const c of cells) {
        while (t[row].length <= c.col) t[row].push("");
        t[row][c.col] = c.value;
      }
    },
  });
  return { io, data };
}
const run = (io: SheetIO, ops: WriteOp[] | string, actionId = "a1") => {
  if (typeof ops === "string") throw new Error(`refused: ${ops}`);
  return runWriteSet(io, { actionId, user: "writer@laserpowerinfra.com", ops, now: new Date("2026-12-15T08:35:00Z") });
};

const TH = [
  "Sr No", "Activity ID", "Gate (auto)", "Activity / Milestone", "Workstream", "Department", "Priority", "Scope / Immediate Next Step", "Responsible Person",
  "Contractor / Vendor", "Depends On (Activity ID)", "Needs (main blocker type)", "Planned Start", "Planned Finish", "Actual Start", "Actual Finish", "Status",
  "Gate Check (auto)", "Delay Status (auto)", "Days Delay (auto)", "RAG (auto)", "Delay / Blocker Reason", "Next Action", "Target Date for Next Action", "Source Ref", "Remarks",
];
const trow = (o: Record<string, string>) => TH.map((h) => o[h] ?? "");
const TRACKER = () => [
  TH,
  trow({ "Sr No": "1", "Activity ID": "G1-01", "Gate (auto)": "Gate 1", "Activity / Milestone": "Check the screw", "Responsible Person": "Ramesh", "Planned Finish": "12-Dec-26", Status: "In Progress", "Gate Check (auto)": "Open – can start", "Delay Status (auto)": "Overdue", "Days Delay (auto)": "3", "RAG (auto)": "Red" }),
  trow({ "Sr No": "2", "Activity ID": "G1-02", "Gate (auto)": "Gate 1", "Activity / Milestone": "Check the barrel", Status: "Completed", "Actual Finish": "10-Dec-26", "RAG (auto)": "Green" }),
];
const T = "EXTRUDER/Tracker", I = "EXTRUDER/Items Required", N = "EXTRUDER/Discussion Notes";
const col = (h: string) => TH.indexOf(h);
const shownAct = (rows: string[][], id: string): ActFields => {
  const r = records({ tab: "Tracker", rows }).find((x) => x["Activity ID"] === id)!;
  return Object.fromEntries(Object.entries(ACT_COLS).map(([k, h]) => [k, r[h]])) as ActFields;
};

const IH = ["Item ID", "Related Activity ID", "Gate (auto)", "Item / Requirement", "Suggested type & specification (Claude – to confirm)", "Available / actual (filled by plant)", "Unit", "Required Qty", "Available Qty", "Balance Qty (auto)", "Procurement Status", "Required By", "Responsible Person", "Remarks / Vendor", "Phase"];
const ITEMS = () => [IH, ["I01", "G1-01", "Gate 1", "Heater band", "", "", "nos", "4", "", "4", "To check", "", "", "", ""], ["I02", "G1-02", "Gate 1", "Thermocouple", "", "", "nos", "2", "1", "1", "To buy", "20-Dec-26", "Ramesh", "", "Current phase"]];
const shownItem = (rows: string[][], id: string): ItemFields => {
  const r = records({ tab: "Items Required", rows }).find((x) => x["Item ID"] === id)!;
  return Object.fromEntries(Object.entries(ITEM_COLS).map(([k, h]) => [k, r[h]])) as ItemFields;
};

const NH = ["Note ID", "Date", "Topic", "Linked Activity / Item ID", "What was discussed / decided", "Decision status", "Owner", "Next step", "Source"];
// D02 was deleted: three notes, highest id D04 – "count + 1" would give D04 again
const NOTES = () => [NH, ["D01", "10-Dec-26", "Screw", "G1-01", "Check wear", "Discussed", "", "", ""], ["D03", "11-Dec-26", "Heaters", "I01", "Ask two vendors", "To confirm", "", "", ""], ["D04", "12-Dec-26", "Barrel", "", "Measure bore", "Decided", "", "", ""]];
const noteRecs = (rows: string[][]) => records({ tab: "Discussion Notes", rows });
const shownNote = (rows: string[][], id: string): NoteFields => {
  const r = noteRecs(rows).find((x) => x["Note ID"] === id)!;
  return Object.fromEntries(Object.entries(NOTE_COLS).map(([k, h]) => [k, r[h]])) as NoteFields;
};
const NEW: NoteFields = { date: "15-Dec-26", topic: "Gearbox", linked: "G1-02", discussed: "Oil to be changed", status: "Discussed", owner: "", nextStep: "", source: "" };

describe("Extruder assembly – dates the way the sheet stores them", () => {
  it("turns the date picker's value into d-Mon-yy and back", () => {
    expect(isoToSheet("2026-12-15")).toBe("15-Dec-26");
    expect(isoToSheet("2026-12-05")).toBe("5-Dec-26");
    expect(isoToSheet("")).toBe("");
    expect(isoToSheet("2026-02-30")).toBe("");
    expect(toISO("5-Dec-26")).toBe("2026-12-05");
    expect(toISO("15-Dec-2026")).toBe("2026-12-15");
    expect(toISO("2026-12-15")).toBe("2026-12-15");
    expect(toISO("TBD")).toBe("");
    expect(toISO("31-Feb-26")).toBe("");
    expect(isSheetDate("15-Dec-26")).toBe(true);
    expect(isSheetDate("2026-12-15")).toBe(false);
    expect(isSheetDate("31-Feb-26")).toBe(false);
  });
  it("refuses a yyyy-mm-dd date in any date cell", () => {
    const s = shownAct(TRACKER(), "G1-01");
    expect(planActivity("G1-01", s, { ...s, plannedStart: "2026-12-15" })).toMatch(/d-Mon-yy/);
    const i = shownItem(ITEMS(), "I01");
    expect(planItem("I01", i, { ...i, requiredBy: "2026-12-20" })).toMatch(/d-Mon-yy/);
    const n = shownNote(NOTES(), "D01");
    expect(planNote("D01", n, { ...n, date: "2026-12-10" })).toMatch(/d-Mon-yy/);
    expect(planNewNote(noteRecs(NOTES()), { ...NEW, date: "2026-12-15" })).toMatch(/d-Mon-yy/);
  });
});

describe("Extruder assembly – Save for an activity (Tracker, row by Activity ID)", () => {
  it("writes only the changed cells of the row with that Activity ID, dates as d-Mon-yy, and logs them", async () => {
    const { io, data } = fake({ [T]: TRACKER() });
    const s = shownAct(TRACKER(), "G1-01");
    const r = await run(io, planActivity("G1-01", s, { ...s, owner: "Suresh", actualStart: "14-Dec-26", remarks: "Started" }));
    expect(r).toEqual({ ok: true, already: false, written: 3 });
    const row = data[T][1];
    expect([row[col("Responsible Person")], row[col("Actual Start")], row[col("Remarks")]]).toEqual(["Suresh", "14-Dec-26", "Started"]);
    expect(data[T][2]).toEqual(TRACKER()[2]); // the other row is untouched
    expect(data["CAPGOODS/Dashboard – Change Log"]).toHaveLength(4);
    expect(data["CAPGOODS/Dashboard – Change Log"][1].slice(1, 3)).toEqual(["EXTRUDER › Tracker", "G1-01"]);
  });
  it("finds the row by its key even when the rows have moved", async () => {
    const moved = [TH, TRACKER()[2], trow({}), TRACKER()[1]];
    const { io, data } = fake({ [T]: moved });
    const s = shownAct(TRACKER(), "G1-01");
    await run(io, planActivity("G1-01", s, { ...s, nextAction: "Call vendor" }));
    expect(data[T][3][col("Next Action")]).toBe("Call vendor");
    expect(data[T][1][col("Next Action")]).toBe("");
  });
  it("never writes a computed column (L14)", () => {
    const s = shownAct(TRACKER(), "G1-01");
    const all: ActFields = { owner: "A", plannedStart: "1-Dec-26", plannedFinish: "2-Dec-26", actualStart: "3-Dec-26", actualFinish: "4-Dec-26", status: "Completed", blocker: "b", nextAction: "n", nextActionDate: "5-Dec-26", remarks: "r" };
    const ops = planActivity("G1-01", s, all) as WriteOp[];
    const heads = ops.flatMap((o) => (o.kind === "set" ? Object.keys(o.set) : []));
    expect(heads.sort()).toEqual(Object.values(ACT_COLS).sort());
    for (const h of [...Object.values(ACT_COLS), ...Object.values(ITEM_COLS), ...Object.values(NOTE_COLS)]) expect(h).not.toMatch(/\(auto\)/);
    for (const h of ["Sr No", "Activity ID", "Gate (auto)", "Gate Check (auto)", "Delay Status (auto)", "Days Delay (auto)", "RAG (auto)"]) expect(heads).not.toContain(h);
  });
  it("L12: Status → Completed is refused without an Actual finish date, and saved with one", async () => {
    const { io, data } = fake({ [T]: TRACKER() });
    const s = shownAct(TRACKER(), "G1-01");
    expect(planActivity("G1-01", s, { ...s, status: "Completed" })).toBe(NEEDS_FINISH);
    expect(typeof planActivity("G1-01", s, { ...s, status: "Completed", actualFinish: " " })).toBe("string");
    const done = shownAct(TRACKER(), "G1-02");
    expect(planActivity("G1-02", done, { ...done, actualFinish: "" })).toBe(NEEDS_FINISH); // the date of a completed activity cannot be removed
    expect(await run(io, planActivity("G1-01", s, { ...s, status: "Completed", actualFinish: "15-Dec-26" }))).toMatchObject({ ok: true, written: 2 });
    expect([data[T][1][col("Status")], data[T][1][col("Actual Finish")]]).toEqual(["Completed", "15-Dec-26"]);
    // a completed activity keeps its other cells editable
    expect(await run(io, planActivity("G1-02", done, { ...done, remarks: "Checked" }), "a2")).toMatchObject({ ok: true, written: 1 });
  });
  it("L12: text that is not a date in Actual finish does not count – Completed is refused; a stored dd-Mon-yyyy date counts", async () => {
    for (const junk of ["TBD", "next week", "2026-12-15", "31-Feb-26", "15/12/26"]) {
      const rows = TRACKER();
      rows[1][col("Actual Finish")] = junk;
      const s = shownAct(rows, "G1-01"); // the row already holds this text; the dialog leaves it unchanged
      expect(planActivity("G1-01", s, { ...s, status: "Completed" })).toBe(NEEDS_FINISH);
    }
    const rows = TRACKER();
    rows[1][col("Actual Finish")] = "14-Dec-2026";
    const s = shownAct(rows, "G1-01");
    const { io, data } = fake({ [T]: rows });
    expect(await run(io, planActivity("G1-01", s, { ...s, status: "Completed" }))).toMatchObject({ ok: true, written: 1 });
    expect(data[T][1][col("Status")]).toBe("Completed");
    expect(isStoredDate("5-Dec-26")).toBe(true);
    expect(isStoredDate("")).toBe(false);
  });
  it("L12 holds against someone else's change: the finish date the dialog showed is gone → stale, nothing written", async () => {
    const rows = TRACKER();
    rows[1][col("Actual Finish")] = "14-Dec-26";
    const s = shownAct(rows, "G1-01"); // the dialog opened on a row that had a finish date
    const { io, data } = fake({ [T]: TRACKER() }); // meanwhile it was removed in the sheet
    expect(await run(io, planActivity("G1-01", s, { ...s, status: "Completed" }))).toEqual({ ok: false, reason: "stale", message: STALE });
    expect(data[T]).toEqual(TRACKER());
  });
  it("stale check: a changed cell that someone else changed since the dialog opened is refused; an untouched one is not", async () => {
    const s = shownAct(TRACKER(), "G1-01");
    const rows = TRACKER();
    rows[1][col("Status")] = "Blocked";
    const { io, data } = fake({ [T]: rows });
    expect(await run(io, planActivity("G1-01", s, { ...s, status: "On Hold" }))).toEqual({ ok: false, reason: "stale", message: STALE });
    expect(data[T][1][col("Status")]).toBe("Blocked");
    expect(await run(io, planActivity("G1-01", s, { ...s, remarks: "Note" }), "a2")).toMatchObject({ ok: true, written: 1 });
    expect(data[T][1][col("Status")]).toBe("Blocked");
  });
  it("refuses a status that is not one of the app's, a missing id and an id that is not in the sheet; no change writes nothing", async () => {
    const s = shownAct(TRACKER(), "G1-01");
    expect(planActivity("G1-01", s, { ...s, status: "Done" })).toMatch(/not one of the choices/);
    expect(planActivity(" ", s, { ...s, remarks: "x" })).toMatch(/no Activity ID/);
    const { io, data } = fake({ [T]: TRACKER() });
    expect((await run(io, planActivity("G9-99", s, { ...s, remarks: "x" }))).ok).toBe(false);
    expect(planActivity("G1-01", s, s)).toEqual([]);
    expect(await run(io, planActivity("G1-01", s, s), "a2")).toEqual({ ok: true, already: true, written: 0 });
    expect(data[T]).toEqual(TRACKER());
  });
  it("the same Save a second time (same action id) writes nothing", async () => {
    const { io, data } = fake({ [T]: TRACKER() });
    const s = shownAct(TRACKER(), "G1-01");
    const ops = () => planActivity("G1-01", s, { ...s, remarks: "Once" });
    await run(io, ops());
    expect(await run(io, ops())).toEqual({ ok: true, already: true, written: 0 });
    expect(data["CAPGOODS/Dashboard – Change Log"]).toHaveLength(2);
  });
});

describe("Extruder assembly – date and number cells are written as real dates and numbers", () => {
  const typedOf = (ops: WriteOp[] | string) => (ops as WriteOp[]).map((o) => (o.kind === "kv" ? [] : [...(o.typed ?? [])].sort()));
  it("every op carries `typed` for its date / number headers, and for no free-text header", () => {
    const a = shownAct(TRACKER(), "G1-01"), i = shownItem(ITEMS(), "I01"), n = shownNote(NOTES(), "D01");
    expect(typedOf(planActivity("G1-01", a, { ...a, plannedStart: "1-Dec-26", remarks: "r" }))).toEqual([["Actual Finish", "Actual Start", "Planned Finish", "Planned Start", "Target Date for Next Action"]]);
    expect(typedOf(planItem("I01", i, { ...i, availableQty: "2", remarks: "r" }))).toEqual([["Available Qty", "Required By"]]);
    expect(typedOf(planNote("D01", n, { ...n, date: "11-Dec-26", topic: "t" }))).toEqual([["Date"]]);
    expect(typedOf(planNewNote(noteRecs(NOTES()), NEW))).toEqual([["Date"]]);
    const free = ["Responsible Person", "Status", "Delay / Blocker Reason", "Next Action", "Remarks", "Available / actual (filled by plant)", "Procurement Status", "Remarks / Vendor", "Phase", "Note ID", "Topic", "Linked Activity / Item ID", "What was discussed / decided", "Decision status", "Owner", "Next step", "Source"];
    for (const h of free) expect(Object.values(TYPED).flat()).not.toContain(h);
  });
  it("the sheet client is told which cells are typed: the date, not the free text", async () => {
    const { io } = fake({ [T]: TRACKER() });
    const seen: { col: number; entered?: boolean }[] = [];
    const spy: SheetIO = withAppend({ read: io.read, write: async (sheet, tab, row, cells) => { if (tab === "Tracker") seen.push(...cells); return io.write(sheet, tab, row, cells); } });
    const s = shownAct(TRACKER(), "G1-01");
    await run(spy, planActivity("G1-01", s, { ...s, actualStart: "14-Dec-26", remarks: "12-Dec-26" }));
    expect(seen.find((c) => c.col === col("Actual Start"))?.entered).toBe(true);
    expect(seen.find((c) => c.col === col("Remarks"))?.entered).toBeFalsy(); // a date typed in a free-text cell stays text
  });
});

describe("Extruder assembly – Save for an item (Items Required, row by Item ID)", () => {
  it("writes the changed cells of the row with that Item ID; Balance Qty (auto) is never written", async () => {
    const { io, data } = fake({ [I]: ITEMS() });
    const s = shownItem(ITEMS(), "I02");
    const ops = planItem("I02", s, { ...s, actual: "1 in store", availableQty: "2", status: "Ordered", requiredBy: "22-Dec-26", phase: "Next phase" }) as WriteOp[];
    expect(ops.flatMap((o) => (o.kind === "set" ? Object.keys(o.set) : []))).not.toContain("Balance Qty (auto)");
    expect(await run(io, ops)).toMatchObject({ ok: true, written: 5 });
    expect(data[I][2]).toEqual(["I02", "G1-02", "Gate 1", "Thermocouple", "", "1 in store", "nos", "2", "2", "1", "Ordered", "22-Dec-26", "Ramesh", "", "Next phase"]);
    expect(data[I][1]).toEqual(ITEMS()[1]);
  });
  it("refuses a quantity that is not a number, a status or phase off the list, and a stale cell", async () => {
    const s = shownItem(ITEMS(), "I01");
    expect(planItem("I01", s, { ...s, availableQty: "two" })).toMatch(/number/);
    expect(planItem("I01", s, { ...s, availableQty: "-1" })).toMatch(/number/);
    expect(planItem("I01", s, { ...s, status: "Lost" })).toMatch(/not one of the choices/);
    expect(planItem("I01", s, { ...s, phase: "Phase 9" })).toMatch(/not one of the choices/);
    expect(planItem("", s, { ...s, remarks: "x" })).toMatch(/no Item ID/);
    const rows = ITEMS();
    rows[1][10] = "Ordered";
    expect(await run(fake({ [I]: rows }).io, planItem("I01", s, { ...s, status: "To buy" }))).toEqual({ ok: false, reason: "stale", message: STALE });
  });
});

describe("Extruder assembly – Save for a discussion note (Discussion Notes, row by Note ID)", () => {
  it("writes the changed cells of the note with that id", async () => {
    const { io, data } = fake({ [N]: NOTES() });
    const s = shownNote(NOTES(), "D03");
    expect(await run(io, planNote("D03", s, { ...s, status: "Decided", nextStep: "Place the order", date: "13-Dec-26" }))).toMatchObject({ ok: true, written: 3 });
    expect(data[N][2]).toEqual(["D03", "13-Dec-26", "Heaters", "I01", "Ask two vendors", "Decided", "", "Place the order", ""]);
    expect(data[N][1]).toEqual(NOTES()[1]);
    expect(data[N]).toHaveLength(4);
  });
  it("refuses an emptied topic or text, a status off the list, a note without an id and a stale cell", async () => {
    const s = shownNote(NOTES(), "D01");
    expect(planNote("D01", s, { ...s, topic: " " })).toMatch(/cannot be left empty/);
    expect(planNote("D01", s, { ...s, discussed: "" })).toMatch(/cannot be left empty/);
    expect(planNote("D01", s, { ...s, status: "Maybe" })).toMatch(/not one of the choices/);
    expect(planNote("", s, { ...s, topic: "x" })).toMatch(/no Note ID/);
    const rows = NOTES();
    rows[1][2] = "Screw and barrel";
    expect(await run(fake({ [N]: rows }).io, planNote("D01", s, { ...s, topic: "Screw wear" }))).toEqual({ ok: false, reason: "stale", message: STALE });
  });
});

describe("Extruder assembly – + Add note → Save (a new Discussion Notes row)", () => {
  it("takes the highest id in use + 1, never count + 1", () => {
    expect(nextNoteId(["D01", "D03", "D04"])).toBe("D05");
    expect(nextNoteId([])).toBe("D01");
    expect(nextNoteId(["D09", "", "note"])).toBe("D10");
  });
  it("appends the note on the first free row with the next free id and the date as d-Mon-yy", async () => {
    const { io, data } = fake({ [N]: NOTES() });
    expect(await run(io, planNewNote(noteRecs(data[N]), NEW))).toMatchObject({ ok: true, already: false });
    expect(data[N][4]).toEqual(["D05", "15-Dec-26", "Gearbox", "G1-02", "Oil to be changed", "Discussed"]);
    expect(data[N].slice(0, 4)).toEqual(NOTES());
  });
  it("never a duplicate: the same Save again (same or new action id) writes nothing", async () => {
    const { io, data } = fake({ [N]: NOTES() });
    const before = noteRecs(data[N]);
    await run(io, planNewNote(before, NEW));
    expect(await run(io, planNewNote(noteRecs(data[N]), NEW))).toEqual({ ok: true, already: true, written: 0 }); // same action id
    expect(planNewNote(noteRecs(data[N]), NEW)).toEqual([]); // a new action id: the note is there already
    expect(await run(io, planNewNote(before, NEW), "a2")).toEqual({ ok: true, already: true, written: 0 }); // planned on an old read: the id is taken, append writes nothing
    expect(data[N]).toHaveLength(5);
    expect(noteThere(noteRecs(data[N]), NEW)).toBe(true);
  });
  it("an id taken by someone else in the same moment is not overwritten, and the action can tell its note is not there", async () => {
    const { io, data } = fake({ [N]: NOTES() });
    const ops = planNewNote(noteRecs(data[N]), NEW); // planned as D05
    data[N].push(["D05", "15-Dec-26", "Motor", "", "Someone else's note", "Discussed"]);
    expect(await run(io, ops)).toEqual({ ok: true, already: true, written: 0 });
    expect(data[N][4][2]).toBe("Motor");
    expect(noteThere(noteRecs(data[N]), NEW)).toBe(false); // → the action answers "Changed by someone else – reload"
  });
  it("refuses a note without a topic, a text or a date, and a status off the list", () => {
    const rows = noteRecs(NOTES());
    expect(planNewNote(rows, { ...NEW, topic: "" })).toMatch(/cannot be left empty/);
    expect(planNewNote(rows, { ...NEW, discussed: "  " })).toMatch(/cannot be left empty/);
    expect(planNewNote(rows, { ...NEW, date: "" })).toMatch(/date of the note/);
    expect(planNewNote(rows, { ...NEW, status: "Maybe" })).toMatch(/not one of the choices/);
  });
});

// The server actions with the guard mocked: only what the input check lets through reaches khgWrite.
const guard = vi.hoisted(() => ({ khgWrite: vi.fn(async (o: { actionId: string }) => ({ ok: true, already: false, written: o.actionId ? 1 : 0 })) }));
vi.mock("../../lib/khg/guard", () => guard);
vi.mock("../../lib/khg/live-read", () => ({ clearLive: () => {}, liveTabs: async () => ({ ok: false, reason: "error", message: "not read in tests" }) }));

describe("Extruder assembly – the action id is a UUID, never free text (it goes into the change log line)", () => {
  it("refuses a crafted or short id before anything is checked or written; a UUID goes through", async () => {
    const { addNote, saveActivity, saveItem, saveNote } = await import("../../components/khg/apps/extruder-assembly/actions.ts");
    const a = shownAct(TRACKER(), "G1-01"), i = shownItem(ITEMS(), "I01"), n = shownNote(NOTES(), "D01");
    for (const actionId of ["x]; action 11111111-1111-4111-8111-111111111111", "12345678", "", "deepak@laserpowerinfra.com; action a1]"]) {
      for (const r of [await saveActivity({ actionId, id: "G1-01", shown: a, next: a }), await saveItem({ actionId, id: "I01", shown: i, next: i }), await saveNote({ actionId, id: "D01", shown: n, next: n }), await addNote({ actionId, next: NEW })]) {
        expect(r).toMatchObject({ ok: false, reason: "refused" });
      }
    }
    expect(guard.khgWrite).not.toHaveBeenCalled();
    const actionId = "3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b";
    expect(await saveActivity({ actionId, id: "G1-01", shown: a, next: a })).toMatchObject({ ok: true });
    expect(guard.khgWrite).toHaveBeenCalledTimes(1);
    expect(guard.khgWrite.mock.calls[0][0].actionId).toBe(actionId);
  });
});

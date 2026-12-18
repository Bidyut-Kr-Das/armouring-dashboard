// The KHG write engine (docs/khg-apps-rules.md section 4): keyed rows, all or none, stale check, no duplicates, logged.
import { withAppend } from "./fake-sheet.ts";
import { describe, expect, it } from "vitest";
import { isMd } from "../../lib/khg/md.ts";
import { isTypedValue, istStamp, mayWrite, nextId, runWriteSet, STALE, type SheetIO, type WriteOp } from "../../lib/khg/write.ts";

const LOG_HEAD = ["Date & time", "Tab", "Key", "What changed", "Old", "New"];
function fake(init: Record<string, string[][]>, failOn?: (sheet: string, tab: string, n: number) => boolean) {
  const data: Record<string, string[][]> = JSON.parse(JSON.stringify({ "CAPGOODS/Dashboard – Change Log": [LOG_HEAD], ...init }));
  let n = 0;
  const io: SheetIO = withAppend({
    read: async (sheet, tab) => JSON.parse(JSON.stringify(data[`${sheet}/${tab}`] ?? [])),
    write: async (sheet, tab, row, cells) => {
      if (failOn?.(sheet, tab, ++n)) throw new Error("boom");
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
const PENDING = [["ID", "Pending item", "Status", "Draft decision (MD, from app)"], ["P01", "Crane reminder", "Open", ""], ["P02", "Spooler query", "Open", ""]];
const run = (io: SheetIO, ops: WriteOp[], actionId = "a1") => runWriteSet(io, { actionId, user: "deepak@laserpowerinfra.com", ops, now: new Date("2026-12-15T08:35:00Z") });
const set = (value: string, extra: Partial<Extract<WriteOp, { kind: "set" }>> = {}): WriteOp => ({ kind: "set", sheet: "CAPGOODS", tab: "App – Pending Items", key: { header: "ID", value: "P02" }, set: { Status: value }, ...extra });

describe("KHG write engine", () => {
  it("changes the row found by its key, and logs time, tab, key, field, user, action, old and new", async () => {
    const { io, data } = fake({ "CAPGOODS/App – Pending Items": PENDING });
    expect(await run(io, [set("Sent")])).toEqual({ ok: true, already: false, written: 1 });
    expect(data["CAPGOODS/App – Pending Items"][2][2]).toBe("Sent");
    expect(data["CAPGOODS/App – Pending Items"][1][2]).toBe("Open");
    expect(data["CAPGOODS/Dashboard – Change Log"][1]).toEqual(["15-Dec-2026 14:05", "App – Pending Items", "P02", "Status [by deepak@laserpowerinfra.com; action a1]", "Open", "Sent"]);
  });
  it("the same action id a second time writes nothing", async () => {
    const { io, data } = fake({ "CAPGOODS/App – Pending Items": PENDING });
    await run(io, [set("Sent")]);
    expect(await run(io, [set("Dropped")])).toEqual({ ok: true, already: true, written: 0 });
    expect(data["CAPGOODS/App – Pending Items"][2][2]).toBe("Sent");
    expect(data["CAPGOODS/Dashboard – Change Log"]).toHaveLength(2);
  });
  it("refuses when the row changed since the page loaded, a key that is missing or there twice, and a column that is not there", async () => {
    const twice = [...PENDING, ["P02", "again", "Open", ""]];
    expect(await run(fake({ "CAPGOODS/App – Pending Items": PENDING }).io, [set("Sent", { expect: { Status: "Reminder sent" } })])).toEqual({ ok: false, reason: "stale", message: STALE });
    expect((await run(fake({ "CAPGOODS/App – Pending Items": twice }).io, [set("Sent")])).ok).toBe(false);
    expect((await run(fake({ "CAPGOODS/App – Pending Items": PENDING }).io, [set("Sent", { key: { header: "ID", value: "P99" } })])).ok).toBe(false);
    expect((await run(fake({ "CAPGOODS/App – Pending Items": PENDING }).io, [set("Sent", { set: { Nope: "x" } })])).ok).toBe(false);
  });
  it("appends a row only when its key is absent – never a duplicate – on the first free row", async () => {
    const { io, data } = fake({ "CAPGOODS/App – Pending Items": PENDING });
    const add = (id: string): WriteOp => ({ kind: "append", sheet: "CAPGOODS", tab: "App – Pending Items", key: { header: "ID", value: id }, row: { ID: id, "Pending item": "New MD request", Status: "Open" } });
    expect(await run(io, [add("P03")], "a2")).toMatchObject({ ok: true, already: false });
    expect(data["CAPGOODS/App – Pending Items"][3]).toEqual(["P03", "New MD request", "Open"]);
    expect(await run(io, [add("P03")], "a3")).toEqual({ ok: true, already: true, written: 0 });
    expect(data["CAPGOODS/App – Pending Items"]).toHaveLength(4);
  });
  it("a key of two cells (and): the same pair is never added twice, another pair is a new row", async () => {
    const { io, data } = fake({ "CALLLIST/Call Log": [["Logged at (IST)", "Call ID", "Result"], ["15-Dec-2026 14:05", "C1", "Not reachable"]] });
    const add = (id: string): WriteOp => ({ kind: "append", sheet: "CALLLIST", tab: "Call Log", key: { header: "Call ID", value: id }, and: { "Logged at (IST)": "15-Dec-2026 14:05" }, row: { "Logged at (IST)": "15-Dec-2026 14:05", "Call ID": id, Result: "Call back later" } });
    expect(await run(io, [add("C1")], "b1")).toEqual({ ok: true, already: true, written: 0 });
    expect(await run(io, [add("C2")], "b2")).toMatchObject({ ok: true, already: false });
    expect(data["CALLLIST/Call Log"]).toHaveLength(3);
  });
  it("typed cells: only a plain number or a d-Mon-yy date goes in as typed; anything else stays plain text", async () => {
    const seen: { value: string; entered?: boolean }[] = [];
    const { io } = fake({ "EXTRUDER/Tracker": [["Activity ID", "Actual Finish", "Remarks"], ["G1-01", "", ""]] });
    const spy: SheetIO = withAppend({ read: io.read, write: async (sh, tab, row, cells) => { if (sh === "EXTRUDER") seen.push(...cells); return io.write(sh, tab, row, cells); } });
    await run(spy, [{ kind: "set", sheet: "EXTRUDER", tab: "Tracker", key: { header: "Activity ID", value: "G1-01" }, set: { "Actual Finish": "15-Dec-26", Remarks: "=1+1" }, typed: ["Actual Finish", "Remarks"] }]);
    expect(seen).toEqual([{ col: 1, value: "15-Dec-26", entered: true }, { col: 2, value: "=1+1", entered: false }]);
    expect(["12", "1,250.5", "5-Dec-26", "15-Dec-2026 14:05"].every(isTypedValue)).toBe(true);
    expect(["=1+1", "+91 98240", "@x", "12 Nos", "2026-12-15", ""].some(isTypedValue)).toBe(false);
  });
  it("all or none: a failed second write puts the first one back", async () => {
    const init = { "CAPGOODS/App – Pending Items": PENDING, "CAPGOODS/App – MD Checklist": [["ID", "Note"], ["G01", ""]] };
    const { io, data } = fake(init, (_s, _t, n) => n === 2);
    const r = await run(io, [set("Sent"), { kind: "set", sheet: "CAPGOODS", tab: "App – MD Checklist", key: { header: "ID", value: "G01" }, set: { Note: "Sent 15-Dec" } }]);
    expect(r).toMatchObject({ ok: false, reason: "failed" });
    expect(data["CAPGOODS/App – Pending Items"]).toEqual(PENDING);
    expect(data["CAPGOODS/App – MD Checklist"][1][1]).toBe("");
    expect(data["CAPGOODS/Dashboard – Change Log"]).toHaveLength(1);
  });
  it("a key-value tab (Control) is changed by its label, with the stale check", async () => {
    const control = [["Call list switch (only Deepak ji can change)", "Running"], ["Changed on", ""], ["Changed by", ""]];
    const { io, data } = fake({ "CALLLIST/Control": control });
    const op = (expect?: string): WriteOp => ({ kind: "kv", sheet: "CALLLIST", tab: "Control", label: "Call list switch (only Deepak ji can change)", value: "Stopped", expect });
    expect((await run(io, [op("Stopped")])).ok).toBe(false);
    expect(await run(io, [op("Running")])).toMatchObject({ ok: true, written: 1 });
    expect(data["CALLLIST/Control"][0][1]).toBe("Stopped");
    expect(data["CAPGOODS/Dashboard – Change Log"][1][1]).toBe("CALLLIST › Control");
  });
  it("the log is written last and in one go: a failed log leaves no action id behind, so a retry really saves", async () => {
    let fail = true;
    const { io, data } = fake({ "CAPGOODS/App – Pending Items": PENDING }, (_s, tab) => tab === "Dashboard – Change Log" && fail);
    expect(await run(io, [set("Sent")], "r1")).toMatchObject({ ok: false, reason: "failed" });
    expect(data["CAPGOODS/App – Pending Items"]).toEqual(PENDING);
    expect(data["CAPGOODS/Dashboard – Change Log"].filter((r) => r.some((c) => c))).toHaveLength(1);
    fail = false;
    expect(await run(io, [set("Sent")], "r1")).toEqual({ ok: true, already: false, written: 1 });
    expect(data["CAPGOODS/App – Pending Items"][2][2]).toBe("Sent");
  });
  it("a new row is added by the sheet, not at a row number read earlier; a failed later step blanks it again", async () => {
    const add: WriteOp = { kind: "append", sheet: "CAPGOODS", tab: "App – Pending Items", key: { header: "ID", value: "P03" }, row: { ID: "P03", Status: "Open" } };
    const { io, data } = fake({ "CAPGOODS/App – Pending Items": PENDING }, (_s, tab) => tab === "Dashboard – Change Log");
    expect((await run(io, [add], "n1")).ok).toBe(false);
    expect(data["CAPGOODS/App – Pending Items"].filter((r) => r.some((c) => c))).toEqual(PENDING);
  });
  it("a row added in this action is not changed by a later op of the same action; one cell is changed once", async () => {
    const { io } = fake({ "CAPGOODS/App – Pending Items": PENDING });
    const add: WriteOp = { kind: "append", sheet: "CAPGOODS", tab: "App – Pending Items", key: { header: "ID", value: "P03" }, row: { ID: "P03", Status: "Open" } };
    expect((await run(io, [add, set("Sent", { key: { header: "ID", value: "P03" } })], "n2")).ok).toBe(false);
    expect((await run(io, [set("Sent"), set("Done")], "n3")).ok).toBe(false);
    expect(await run(io, [add, add], "n4")).toMatchObject({ ok: true, written: 2 });
  });
  it("two people adding the same key in the same moment both keep their row, and the second is told", async () => {
    const { io, data } = fake({ "EXTRUDER/Discussion Notes": [["Note ID", "Topic"], ["D12", "x"]] });
    const add = (topic: string): WriteOp => ({ kind: "append", sheet: "EXTRUDER", tab: "Discussion Notes", key: { header: "Note ID", value: "D13" }, row: { "Note ID": "D13", Topic: topic } });
    // the other writer's row lands after this action's read and before its append
    let raced = false;
    const racing: SheetIO = { ...io, append: async (sheet, tab, rows) => { if (tab === "Discussion Notes" && !raced) { raced = true; await io.append(sheet, tab, [[{ col: 0, value: "D13" }, { col: 1, value: "theirs" }]]); } return io.append(sheet, tab, rows); } };
    const r = await run(racing, [add("mine")], "n5");
    expect(r).toMatchObject({ ok: true, already: false });
    expect(r.ok && r.warning).toContain("twice");
    expect(data["EXTRUDER/Discussion Notes"].slice(2)).toEqual([["D13", "theirs"], ["D13", "mine"]]);
  });
  it("only allow-listed tabs: Mail Log (n8n only), the change log itself and unknown sheets are refused", async () => {
    expect(mayWrite("CAPGOODS", "Mail Log")).toBe(false);
    expect(mayWrite("CAPGOODS", "App – Pending Items")).toBe(true);
    expect(mayWrite("OTHER", "Tracker")).toBe(false);
    const { io } = fake({});
    for (const tab of ["Mail Log", "App – Change Log", "Dashboard – Change Log", "Dashboard – Journal"]) expect((await run(io, [{ kind: "set", sheet: "CAPGOODS", tab, key: { header: "ID", value: "x" }, set: {} }])).ok).toBe(false);
  });
  it("new ids are the next free number, never count + 1", () => {
    expect(nextId(["P01", "P02", "P07"], "P")).toBe("P08");
    expect(nextId(["G01", "R03"], "G")).toBe("G02");
    expect(nextId([], "P")).toBe("P01");
    expect(nextId(["D1", "D2", "D12"], "D", 1)).toBe("D13");
  });
  it("time is written in India time; the MD is known by his e-mail, not the admin role", () => {
    expect(istStamp(new Date("2026-12-14T19:00:00Z"))).toBe("15-Dec-2026 00:30");
    expect(isMd({ email: "Deepak@laserpowerinfra.com" })).toBe(true);
    expect(isMd({ email: "puja.agarwal@laserpowerinfra.com" })).toBe(false);
    expect(isMd(null)).toBe(false);
  });
});

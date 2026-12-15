import { describe, expect, it } from "vitest";
import {
  CAGES,
  buildModel,
  cageOf,
  cageState,
  cardOf,
  fromRead,
  info,
  isDone,
  isLate,
  openItems,
  parseDay,
  split,
  tileOf,
  toRows,
  todayIST,
  type WorkRow,
} from "../../../lib/khg/apps/drum-cages.ts";

const row = (p: Partial<WorkRow>): WorkRow => ({ cageId: "", stage: "", work: "", contractor: "", person: "", target: "", status: "", doneDate: "", remarks: "", lastMeeting: "", ...p });
const TODAY = Date.UTC(2026, 11, 15); // 15-Dec-2026
const [A, B] = CAGES;

describe("dates and status", () => {
  it("parses d-Mon-yyyy only", () => {
    expect(parseDay("15-Dec-2026")).toBe(TODAY);
    expect(parseDay("by 1-Jan-2027 latest")).toBe(Date.UTC(2027, 0, 1));
    expect(parseDay("15/12/2026")).toBeNull();
    expect(parseDay("15-Xyz-2026")).toBeNull();
    expect(parseDay("")).toBeNull();
  });
  it("takes today as the India calendar day", () => {
    expect(todayIST(new Date("2026-12-14T19:00:00Z"))).toBe(TODAY); // 00:30 IST on the 15th
    expect(todayIST(new Date("2026-12-14T18:00:00Z"))).toBe(Date.UTC(2026, 11, 14));
  });
  it("done = Done / Completed (any case, at the start)", () => {
    expect(isDone("Done")).toBe(true);
    expect(isDone("completed 10-Dec")).toBe(true);
    expect(isDone("Not done")).toBe(false);
    expect(isDone("")).toBe(false);
  });
  it("late = not done and target before today", () => {
    expect(isLate(row({ status: "In Progress", target: "14-Dec-2026" }), TODAY)).toBe(true);
    expect(isLate(row({ status: "In Progress", target: "15-Dec-2026" }), TODAY)).toBe(false);
    expect(isLate(row({ status: "Done", target: "01-Dec-2026" }), TODAY)).toBe(false);
    expect(isLate(row({ status: "Not Started", target: "" }), TODAY)).toBe(false);
  });
});

describe("rows", () => {
  const recs: Record<string, string>[] = [
    { "Sr No (auto)": "1", "Cage ID": "A", Stage: "Paver", "Work Description": "Lay pavers", Contractor: "X", "Responsible Person": "Y", "Target Date": "01-Dec-2026", Status: "Done", "Done Date": "30-Nov-2026", Remarks: "r", "Last Meeting Update": "u" },
    { "Sr No (auto)": "2", "Cage ID": "", Stage: "blank" },
    { "Sr No (auto)": "3", "Cage ID": "MTG-33", "Work Description": "Damage in cage B (15:10)", Status: "Open" },
    { "Sr No (auto)": "4", "Cage ID": "D", Stage: "other" },
  ];
  it("reads by header name, drops rows without a Cage ID, splits stages and meeting items", () => {
    const all = toRows(recs);
    expect(all).toHaveLength(3);
    expect(all[0]).toMatchObject({ cageId: "A", stage: "Paver", work: "Lay pavers", contractor: "X", person: "Y", target: "01-Dec-2026", status: "Done", doneDate: "30-Nov-2026", remarks: "r", lastMeeting: "u" });
    const { rows, mtg } = split(all);
    expect(rows.map((r) => r.cageId)).toEqual(["A"]);
    expect(mtg.map((r) => r.cageId)).toEqual(["MTG-33"]);
  });
  it("finds the cage a meeting item names", () => {
    expect(cageOf("Damage in cage B (15:10)")).toBe("B");
    expect(cageOf("Cages c and M")).toBe("C");
    expect(cageOf("General point")).toBe("");
  });
});

describe("cage info, tiles and L16", () => {
  const rows = [
    row({ cageId: "A", stage: "Paver", status: "Done" }),
    row({ cageId: "A", stage: "Locking", status: "Done" }),
    row({ cageId: "B", stage: "Paver", status: "Done" }),
    row({ cageId: "B", stage: "Locking", status: "In Progress", target: "10-Dec-2026" }),
    row({ cageId: "B", stage: "Gate", status: "Not Started", target: "18-Dec-2026" }),
  ];
  it("all stages done: complete, not red even after the handover date", () => {
    const x = info(A, rows, TODAY);
    expect(x).toMatchObject({ d: 2, all: true, hoLate: false, red: false });
    const t = tileOf(A, rows, TODAY);
    expect(t).toMatchObject({ tc: "#2e7d32", done: 2, total: 2, all: true, handover: "Handover 01-Dec", line: "Handed to Suman Sarkar", state: "Handed over" });
    expect(t.steps.map((s) => s.cls)).toEqual(["d", "d"]);
  });
  it("a stage past its date turns the tile red", () => {
    const t = tileOf(B, rows, TODAY);
    expect(t).toMatchObject({ tc: "var(--bad)", red: true, all: false, hoLate: false, done: 1, total: 3, line: "Now: Locking · In Progress · 1 stage past date", state: "In progress" });
    expect(t.steps.map((s) => s.cls)).toEqual(["d", "l", ""]);
  });
  it("handover date passed with stages open is late", () => {
    expect(info(B, rows, Date.UTC(2026, 11, 16)).hoLate).toBe(true);
    expect(info(B, rows, TODAY).hoLate).toBe(false); // on the day itself is not late
  });
  it("L16: Handed over only when all stages are Done; a cage with no stages is never handed over", () => {
    expect(cageState(info(A, rows, TODAY))).toBe("Handed over");
    expect(cageState(info(B, rows, TODAY))).toBe("In progress");
    expect(cageState(info(A, [], TODAY))).toBe("In progress");
  });
});

describe("cards and open items", () => {
  it("card colours and chips", () => {
    expect(cardOf(row({ stage: "S", contractor: "X", person: "Y", status: "Done", doneDate: "01-Dec-2026", target: "02-Dec-2026" }), TODAY)).toMatchObject({ sc: "var(--ok)", title: "S", sub: "X · Y", statusCls: "ok", second: { text: "done 01-Dec-2026", cls: "" } });
    expect(cardOf(row({ work: "W", status: "In Progress", target: "01-Dec-2026" }), TODAY)).toMatchObject({ sc: "var(--bad)", title: "W", sub: "", statusCls: "bad", second: { text: "Late · target 01-Dec-2026", cls: "bad" } });
    expect(cardOf(row({ status: "In Progress", target: "20-Dec-2026" }), TODAY)).toMatchObject({ sc: "var(--acc)", statusCls: "", second: { text: "target 20-Dec-2026", cls: "" } });
    expect(cardOf(row({}), TODAY)).toMatchObject({ sc: "var(--amb)", status: "—", second: null });
  });
  it("open items: late handover, late stages, open meeting items without the time stamp", () => {
    const rows = [row({ cageId: "M", stage: "Gate", status: "In Progress", target: "09-Dec-2026" })];
    const mtg = [row({ cageId: "MTG-33", work: "Damage in cage M (15:10)", status: "Open" }), row({ cageId: "MTG-1", work: "x", status: "Done" })];
    expect(openItems(rows, mtg, TODAY)).toEqual([
      { lead: "Cage A:", text: "handover date 01-Dec-2026 has passed and 0 stage(s) still open." },
      { lead: "Cage C:", text: "handover date 14-Dec-2026 has passed and 0 stage(s) still open." },
      { lead: "Cage M:", text: "handover date 10-Dec-2026 has passed and 1 stage(s) still open." },
      { lead: "Cage M · Gate:", text: "In Progress, target 09-Dec-2026 passed." },
      { lead: "MTG-33:", text: "Damage in cage M", chip: "Open" },
    ]);
    const m = buildModel([...rows, ...mtg], TODAY);
    const d = m.details.find((x) => x.id === "M")!;
    expect(d.stages).toHaveLength(1);
    expect(d.meeting).toHaveLength(1);
    expect(d.meeting[0]).toMatchObject({ title: "MTG-33", lastMeeting: "" });
  });
});

describe("live read", () => {
  it("a failed read gives the reader's reason and no rows", () => {
    expect(fromRead({ ok: false, reason: "not-shared", message: "This sheet is not shared with the app's Google service account yet." })).toEqual({ ok: false, message: "This sheet is not shared with the app's Google service account yet." });
  });
  it("a good read is parsed from the Cage Work tab by header", () => {
    const at = new Date("2026-12-15T09:35:00Z");
    const d = fromRead({ ok: true, at, tabs: [{ tab: "Cage Work", rows: [["Sr No (auto)", "Cage ID", "Stage", "Status"], ["1", "A", "Paver", "Done"]] }] }, at);
    expect(d.ok).toBe(true);
    if (d.ok) {
      expect(d.updated).toMatch(/^Updated 0?3:05/);
      expect(d.model.tiles[0]).toMatchObject({ id: "A", done: 1, total: 1, all: true });
      expect(d.model.tiles[1]).toMatchObject({ id: "B", total: 0, all: false });
    }
  });
});

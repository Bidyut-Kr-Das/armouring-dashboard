// Lintu shed app: the pure logic of lib/khg/apps/lintu-shed.ts (row choice by header, dates, late, tiles, open list).
import { describe, expect, it } from "vitest";
import type { LiveRead } from "../../../lib/khg/live.ts";
import { AREAS, H, IDS, KPIS, areaViews, barWidths, build, cardOf, cleanActivity, isDone, isLate, lintuRows, openPoints, parseDate, todayIST, toRow, type TrackerRow } from "../../../lib/khg/apps/lintu-shed.ts";

const TODAY: [number, number, number] = [2026, 11, 15];
const row = (p: Partial<TrackerRow>): TrackerRow => ({ id: "", activity: "", workstream: "", owner: "", vendor: "", plannedFinish: "", status: "", blockers: "", next: "", target: "", lastUpdate: "", ...p });

describe("lintu shed: tracker rows", () => {
  it("reads a row by header name", () => {
    const r = toRow({ [H.id]: "G3-01", [H.activity]: "Lean-to shed steel", [H.owner]: "Gautam", [H.status]: "In progress", [H.target]: "20-Dec-26", "Sr No": "9" });
    expect(r).toMatchObject({ id: "G3-01", activity: "Lean-to shed steel", owner: "Gautam", status: "In progress", target: "20-Dec-26", vendor: "" });
  });

  it("takes the fixed ids, meeting rows naming the shed, and lean-to workstream rows only", () => {
    const recs: Record<string, string>[] = [
      { [H.id]: "G3-01", [H.activity]: "Steel" },
      { [H.id]: " G4-02 ", [H.activity]: "Soil" },
      { [H.id]: "G1-01", [H.activity]: "Lintu shed mention in a non-meeting row" },
      { [H.id]: "MTG-99", [H.activity]: "Das Babu to send tie beam detail" },
      { [H.id]: "MTG-98", [H.activity]: "Crane rail order" },
      { [H.id]: "G9-09", [H.activity]: "Other", [H.workstream]: "Lean-to shed" },
    ];
    expect(lintuRows(recs).map((r) => r.id.trim())).toEqual(["G3-01", "G4-02", "MTG-99", "G9-09"]);
    expect(IDS).toEqual(expect.arrayContaining(["G3-01", "G3-02", "G4-02"])); // rule L11
  });

  it("parses sheet dates and nothing else", () => {
    expect(parseDate("12-Dec-26")).toEqual([2026, 11, 12]);
    expect(parseDate("due 3-Jan-2027 (revised)")).toEqual([2027, 0, 3]);
    expect(parseDate("12-DEC-26")).toBeNull();
    expect(parseDate("2026-12-12")).toBeNull();
    expect(parseDate("")).toBeNull();
  });

  it("today is the India date", () => {
    expect(todayIST(new Date("2026-12-14T19:00:00Z"))).toEqual([2026, 11, 15]);
    expect(todayIST(new Date("2026-12-14T18:00:00Z"))).toEqual([2026, 11, 14]);
  });

  it("done, late and the cleaned activity", () => {
    expect(isDone("Completed")).toBe(true);
    expect(isDone("closed – 3-Dec")).toBe(true);
    expect(isDone("Not done")).toBe(false);
    expect(isLate(row({ target: "14-Dec-26" }), TODAY)).toBe(true);
    expect(isLate(row({ target: "15-Dec-26" }), TODAY)).toBe(false);
    expect(isLate(row({ plannedFinish: "1-Dec-26" }), TODAY)).toBe(true);
    expect(isLate(row({ target: "20-Dec-26", plannedFinish: "1-Dec-26" }), TODAY)).toBe(false); // next-action date first
    expect(isLate(row({ target: "1-Dec-26", status: "Done" }), TODAY)).toBe(false);
    expect(isLate(row({}), TODAY)).toBe(false);
    expect(cleanActivity("Finalise Utkarsh (12:05, 14:30)")).toBe("Finalise Utkarsh");
    expect(cleanActivity("Floor (175 mm)")).toBe("Floor (175 mm)");
  });
});

describe("lintu shed: screen", () => {
  it("a card: owner, vendor, status and colour", () => {
    expect(cardOf(row({ id: "G3-01", vendor: "In-house", target: "1-Dec-26" }), TODAY)).toMatchObject({ owner: "Owner not set", vendor: "", status: "—", late: true, colour: "var(--bad)", target: "1-Dec-26" });
    expect(cardOf(row({ vendor: "Utkarsh", status: "In Progress", target: "30-Dec-26" }), TODAY)).toMatchObject({ vendor: "Utkarsh", late: false, colour: "var(--acc)" });
    expect(cardOf(row({ status: "Completed", target: "1-Dec-26" }), TODAY)).toMatchObject({ done: true, late: false, colour: "var(--ok)" });
    expect(cardOf(row({ status: "Not started" }), TODAY).colour).toBe("var(--amb)");
  });

  it("tiles count open and late rows of their ids; no rows gives clear tiles", () => {
    const rows = [row({ id: "G3-01", target: "1-Dec-26" }), row({ id: "MTG-33", status: "Done" }), row({ id: "MTG-55", target: "30-Dec-26" })];
    const v = areaViews(rows, TODAY);
    expect(v.map((a) => a.k)).toEqual(["S", "C", "F", "P", "D"]);
    expect(v[0]).toMatchObject({ open: 1, late: 1, red: true });
    expect(v[0].cards.map((c) => c.id)).toEqual(["G3-01", "MTG-33"]);
    expect(v[1]).toMatchObject({ open: 1, late: 0, red: false }); // MTG-55 is in Civil and in Design
    expect(v[4].cards.map((c) => c.id)).toEqual(["MTG-55"]);
    for (const a of areaViews([], TODAY)) expect(a).toMatchObject({ open: 0, late: 0, red: false, cards: [] });
  });

  it("open points: not done only, late first, sheet order kept", () => {
    const rows = [row({ id: "A", target: "30-Dec-26" }), row({ id: "B", status: "Closed" }), row({ id: "C", target: "1-Dec-26", owner: "Gautam" }), row({ id: "D" }), row({ id: "E", target: "2-Dec-26" })];
    const o = openPoints(rows, TODAY);
    expect(o.map((x) => x.id)).toEqual(["C", "E", "A", "D"]);
    expect(o[0]).toMatchObject({ late: true, status: "—", owner: "Gautam" });
  });

  it("bars are a share of the largest", () => {
    expect(barWidths([["a", 50, "#000"], ["b", 100, "#000"]])).toEqual([50, 100]);
  });

  it("typed-in content is as in the source", () => {
    expect(KPIS.map((k) => k.value)).toEqual(["₹91.7 L", "₹66.5 L", "10 + 8", "8.85 t/m²"]);
    expect(AREAS.map((a) => a.c)).toEqual(["#1f5fbf", "#8e44ad", "#b35c00", "#2e7d32", "#455a64"]);
  });
});

describe("lintu shed: build from the live reads", () => {
  const notShared: LiveRead = { ok: false, reason: "not-shared", message: "This sheet is not shared with the app's Google service account yet." };
  const head = ["Sr No", "Activity ID", "Gate", "Activity /\nMilestone", H.workstream, H.owner, H.status, H.target];
  const tracker: LiveRead = {
    ok: true,
    at: new Date("2026-12-15T04:35:00Z"),
    tabs: [{ tab: "Tracker", rows: [head, ["1", "G3-01", "G3", "Lean-to steel (10:05)", "", "Gautam", "In progress", "10-Dec-26"], ["2", "G1-01", "G1", "Other", "", "", "", ""], ["", "", "", "", "", "", "", ""]] }],
  };
  const sides = [{ name: "Lintu shed civil comparison", read: notShared }, { name: "Lintu shed PEB BOQ", read: notShared }];

  it("reads the tracker by header and names the sheets that are not shared", () => {
    const d = build(tracker, sides, new Date("2026-12-15T06:00:00Z"));
    expect(d.loaded).toBe(true);
    expect(d.err).toBe(false);
    expect(d.state.startsWith("Updated ")).toBe(true);
    expect(d.open).toEqual([{ id: "G3-01", text: "Lean-to steel", status: "In progress", late: true, owner: "Gautam" }]);
    expect(d.areas[0]).toMatchObject({ open: 1, late: 1, red: true });
    expect(d.notes).toEqual(["Lintu shed civil comparison: This sheet is not shared with the app's Google service account yet.", "Lintu shed PEB BOQ: This sheet is not shared with the app's Google service account yet."]);
  });

  it("a failed tracker read shows its reason and no rows", () => {
    const d = build(notShared, [], new Date("2026-12-15T06:00:00Z"));
    expect(d).toMatchObject({ loaded: false, err: true, state: notShared.message, open: [], notes: [] });
    expect(d.areas.every((a) => a.cards.length === 0 && a.open === 0)).toBe(true);
  });

  it("a tracker without the tab gives no rows", () => {
    expect(build({ ok: true, at: new Date(), tabs: [] }, []).open).toEqual([]);
  });
});

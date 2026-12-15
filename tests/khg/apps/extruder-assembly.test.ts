// Extruder assembly app (Cable mfg unit new) – the pure logic ported from reference/khg-apps/extruder-assembly.html.
// No network, no live sheet: rows are built here through the shared reader's `records`.
import { describe, expect, it } from "vitest";
import { records, type LiveRead } from "../../../lib/khg/live.ts";
import {
  AF, IF, NF, activitiesOf, dataOf, doneOf, filterActs, filterItems, filterNotes, filtersOf, gatesOf, gcClass, itemColour, itemsOf, linkedNotes,
  messageOf, newNoteId, noteColour, noteCount, noteIds, noteTagText, notesOf, pctOf, peopleOf, phaseTag, ragClass, sheetDate, stClass, vendorsDiscussed,
} from "../../../lib/khg/apps/extruder-assembly.ts";

const TRACKER_HEAD = [
  "Sr No", "Activity ID", "Gate (auto)", "Activity / Milestone", "Workstream", "Department", "Priority", "Scope / Immediate Next Step", "Responsible Person",
  "Contractor / Vendor", "Depends On (Activity ID)", "Needs (main blocker type)", "Planned Start", "Planned Finish", "Actual Start", "Actual Finish", "Status",
  "Gate Check (auto)", "Delay Status (auto)", "Days Delay (auto)", "RAG (auto)", "Delay / Blocker Reason", "Next Action", "Target Date for Next Action", "Source Ref", "Remarks",
];
const act = (id: string, gate: string, name: string, o: Partial<Record<string, string>> = {}) => TRACKER_HEAD.map((h) => (h === "Activity ID" ? id : h === "Gate (auto)" ? gate : h === "Activity / Milestone" ? name : (o[h] ?? "")));
const tracker = records({
  tab: "Tracker",
  rows: [
    TRACKER_HEAD,
    act("G1-01", "Gate 1 – Survey", "Check the screw", { Status: "Completed", "Gate Check (auto)": "Open – can start", "RAG (auto)": "Green", "Responsible Person": "Ramesh", "Planned Finish": "12-Dec-26" }),
    act("G1-02", "Gate 1 – Survey", "Check the barrel", { Status: "In Progress", "Gate Check (auto)": "Open – can start", "RAG (auto)": "Red", "Delay Status (auto)": "Overdue", "Days Delay (auto)": "3" }),
    act("G2-01", "Gate 2 – Heaters", "Order heaters", { "Gate Check (auto)": "Locked – Gate 1 not closed", "RAG (auto)": "Amber" }),
    act("G2-02", "Gate 2 – Heaters", "Fit heaters", { "Gate Check (auto)": "Waiting for G2-01", "RAG (auto)": "Purple" }),
    act("", "Gate 2 – Heaters", ""), // no activity text: left out
  ],
});

const ITEMS_HEAD = [
  "Item ID", "Related Activity ID", "Gate (auto)", "Item / Requirement", "Suggested type & specification (Claude – to confirm)", "Available / actual (filled by plant)",
  "Unit", "Required Qty", "Available Qty", "Balance Qty (auto)", "Procurement Status", "Required By", "Responsible Person", "Remarks / Vendor", "Phase",
];
const item = (id: string, name: string, status: string, phase: string) => ITEMS_HEAD.map((h) => (h === "Item ID" ? id : h === "Item / Requirement" ? name : h === "Procurement Status" ? status : h === "Phase" ? phase : ""));
const items = records({
  tab: "Items Required",
  rows: [
    ITEMS_HEAD,
    item("I01", "Band heater", "To buy", "Current phase"),
    item("I02", "Thermocouple", "", ""),
    item("I03", "Gearbox oil", "Available in stock", "Next phase"),
    item("I04", "Screw", "Available – needs repair", "Not decided"),
    item("I05", "Hopper", "Ordered", "Current phase"),
    item("I06", "", "To buy", ""), // no item text: left out
  ],
});

const NOTES_HEAD = ["Note ID", "Date", "Topic", "Linked Activity / Item ID", "What was discussed / decided", "Decision status", "Owner", "Next step", "Source"];
const notes = records({
  tab: "Discussion Notes",
  rows: [
    NOTES_HEAD,
    ["D01", "12-Dec-26", "Heater vendors", "I01, G2-01", "Three makers named", "To confirm", "Ramesh", "Call them", "MD voice note"],
    ["D02", "13-Dec-26", "Screw wear", "G1-01 I04", "Measure before repair", "Decided", "", "", ""],
    ["D03", "14-Dec-26", "Oil", "I03", "Use the stock", "", "", "", ""],
    ["", "", "", "", "", "", "Someone", "", ""], // neither id nor text: left out
  ],
});

const A = activitiesOf(tracker), I = itemsOf(items), N = notesOf(notes);
const ids = (l: { id: string }[]) => l.map((x) => x.id);

describe("extruder assembly: reading the tabs by header", () => {
  it("keeps only rows with an activity / item / note, fields by header name", () => {
    expect(ids(A)).toEqual(["G1-01", "G1-02", "G2-01", "G2-02"]);
    expect(A[0]).toMatchObject({ gate: "Gate 1 – Survey", activity: "Check the screw", status: "Completed", owner: "Ramesh", plannedFinish: "12-Dec-26", rag: "Green" });
    expect(ids(I)).toEqual(["I01", "I02", "I03", "I04", "I05"]);
    expect(ids(N)).toEqual(["D01", "D02", "D03"]);
    expect(N[0]).toMatchObject({ date: "12-Dec-26", topic: "Heater vendors", linked: "I01, G2-01", status: "To confirm", source: "MD voice note" });
  });

  it("reads columns by header even when the sheet's column order changes", () => {
    const moved = records({ tab: "Discussion Notes", rows: [["Topic", "Note ID", "What was discussed / decided"], ["Oil", "D09", "Use the stock"]] });
    expect(notesOf(moved)[0]).toMatchObject({ id: "D09", topic: "Oil", discussed: "Use the stock", date: "" });
  });

  it("people: the names, blanks left out", () => {
    expect(peopleOf(records({ tab: "Responsible Person Master", rows: [["Responsible Person", "WhatsApp Mobile No."], ["Ramesh", "x"], ["", "y"], ["Sunil", ""]] }))).toEqual(["Ramesh", "Sunil"]);
  });

  it("missing tabs give empty lists; a failed read shows the reader's line", () => {
    const d = dataOf({ tracker: [], items: [], notes: [], people: [] });
    expect(d).toEqual({ acts: [], items: [], notes: [], people: [] });
    const bad: LiveRead = { ok: false, reason: "not-shared", message: "This sheet is not shared with the app's Google service account yet." };
    expect(messageOf(bad, d)).toBe("This sheet is not shared with the app's Google service account yet.");
    const ok: LiveRead = { ok: true, at: new Date("2026-12-15T04:35:00Z"), tabs: [] };
    const full = dataOf({ tracker, items, notes, people: [] });
    expect(messageOf(ok, full)).toMatch(/^Updated 10:05.* · 4 activities, 5 items, 3 notes$/);
  });
});

describe("extruder assembly: notes linked to an id", () => {
  it("splits linked ids on spaces and commas", () => {
    expect(noteIds("I01, G2-01")).toEqual(["I01", "G2-01"]);
    expect(noteIds("G1-01 I04")).toEqual(["G1-01", "I04"]);
    expect(noteIds("")).toEqual([]);
  });
  it("counts notes per id, whole ids only", () => {
    expect(noteCount(N, "I01")).toBe(1);
    expect(noteCount(N, "G1-01")).toBe(1);
    expect(noteCount(N, "G1")).toBe(0);
    expect(ids(linkedNotes(N, "I04"))).toEqual(["D02"]);
    expect(noteTagText(1)).toBe("1 discussion note");
    expect(noteTagText(2)).toBe("2 discussion notes");
  });
  it("vendors discussed: a linked note that says vendor in its topic or text", () => {
    expect(vendorsDiscussed(N, "I01")).toBe(true);
    expect(vendorsDiscussed(N, "I04")).toBe(false);
    expect(vendorsDiscussed(N, "I02")).toBe(false);
  });
});

describe("extruder assembly: chips and colours", () => {
  it("gate check class", () => {
    expect(gcClass("Open – can start")).toBe("gc-Open");
    expect(gcClass("Locked – Gate 1 not closed")).toBe("gc-Lock");
    expect(gcClass("Waiting for G2-01")).toBe("gc-Wait");
    expect(gcClass("Warning: Started before gate opened")).toBe("gc-Warn");
    expect(gcClass("")).toBe("");
  });
  it("status class is st- + the first word", () => {
    expect(stClass("In Progress")).toBe("st-In");
    expect(stClass("Completed")).toBe("st-Completed");
    expect(stClass("Blocked")).toBe("st-Blocked");
    expect(stClass("")).toBe("st-");
  });
  it("card borders", () => {
    expect(ragClass("Red")).toBe("Red");
    expect(ragClass("Purple")).toBe("");
    expect(itemColour("To buy")).toBe("Red");
    expect(itemColour("")).toBe("Amber");
    expect(itemColour("Available – needs repair")).toBe("Amber");
    expect(itemColour("Ordered")).toBe("Green");
    expect(noteColour("To confirm")).toBe("Amber");
    expect(noteColour("Decided")).toBe("Green");
    expect(noteColour("")).toBe("");
  });
  it("phase chip", () => {
    expect(phaseTag("Current phase")).toEqual({ cls: "st-In", text: "Current phase" });
    expect(phaseTag("Next phase")).toEqual({ cls: "nn", text: "Next phase" });
    expect(phaseTag("Not decided")).toEqual({ cls: "gc-Wait", text: "Phase not decided" });
    expect(phaseTag("")).toEqual({ cls: "gc-Wait", text: "Phase not decided" });
  });
  it("gates in sheet order, done count, bar width", () => {
    expect(gatesOf(A)).toEqual(["Gate 1 – Survey", "Gate 2 – Heaters"]);
    expect(doneOf(A)).toBe(1);
    expect(pctOf(1, 2)).toBe(50);
    expect(pctOf(1, 3)).toBe(33);
    expect(pctOf(0, 0)).toBe(0);
  });
  it("filter chip lists as in the app", () => {
    expect(AF.map((f) => f[1])).toEqual(["All", "Discussed", "Not discussed", "Can start now", "Red", "Waiting / locked", "Completed"]);
    expect(IF).toHaveLength(10);
    expect(NF.map((f) => f[0])).toEqual(["all", "new", "conf", "dec"]);
    expect(filtersOf("A")).toBe(AF);
    expect(filtersOf("I")).toBe(IF);
    expect(filtersOf("N")).toBe(NF);
  });
});

describe("extruder assembly: filters", () => {
  const fa = (filt: string, gate = "", q = "") => ids(filterActs(A, N, { gate, filt, q }));
  it("activities", () => {
    expect(fa("all")).toEqual(["G1-01", "G1-02", "G2-01", "G2-02"]);
    expect(fa("open")).toEqual(["G1-02"]); // open and not completed
    expect(fa("red")).toEqual(["G1-02"]);
    expect(fa("wait")).toEqual(["G2-01", "G2-02"]);
    expect(fa("done")).toEqual(["G1-01"]);
    expect(fa("disc")).toEqual(["G1-01", "G2-01"]);
    expect(fa("nodisc")).toEqual(["G1-02", "G2-02"]);
    expect(fa("all", "Gate 2 – Heaters")).toEqual(["G2-01", "G2-02"]);
    expect(fa("all", "", "  RAMESH ")).toEqual(["G1-01"]); // any cell of the row, case ignored
    expect(fa("wait", "Gate 1 – Survey")).toEqual([]);
  });
  const fi = (filt: string, q = "") => ids(filterItems(I, N, { filt, q }));
  it("items", () => {
    expect(fi("all")).toEqual(["I01", "I02", "I03", "I04", "I05"]);
    expect(fi("vend")).toEqual(["I01"]);
    expect(fi("cur")).toEqual(["I01", "I05"]);
    expect(fi("next")).toEqual(["I03"]);
    expect(fi("nd")).toEqual(["I02", "I04"]); // blank phase counts as Not decided
    expect(fi("disc")).toEqual(["I01", "I03", "I04"]);
    expect(fi("nodisc")).toEqual(["I02", "I05"]);
    expect(fi("check")).toEqual([]); // a blank status is shown as To check but is not matched by the chip (as the app)
    expect(fi("buy")).toEqual(["I01", "I05"]);
    expect(fi("ok")).toEqual(["I03", "I04"]);
    expect(fi("all", "hopper")).toEqual(["I05"]);
  });
  const fn = (filt: string, q = "") => ids(filterNotes(N, { filt, q }));
  it("notes, newest first", () => {
    expect(fn("all")).toEqual(["D03", "D02", "D01"]);
    expect(fn("conf")).toEqual(["D01"]);
    expect(fn("dec")).toEqual(["D02"]);
    expect(fn("all", "voice")).toEqual(["D01"]);
    expect(ids(N)).toEqual(["D01", "D02", "D03"]); // the list itself is not turned round
  });
});

describe("extruder assembly: new note sheet", () => {
  it("next note id as the app shows it", () => {
    expect(newNoteId(0)).toBe("D01");
    expect(newNoteId(3)).toBe("D04");
    expect(newNoteId(11)).toBe("D12");
  });
  it("today as the sheet stores dates, d-Mon-yy in IST", () => {
    expect(sheetDate(new Date("2026-12-15T04:35:00Z"))).toBe("15-Dec-26");
    expect(sheetDate(new Date("2026-12-04T20:00:00Z"))).toBe("5-Dec-26"); // 01:30 IST next day
  });
});

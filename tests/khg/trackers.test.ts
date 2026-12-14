import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ShedPlan } from "../../components/khg/shed-plan.tsx";
import { BLOCKS, GATES, OPEN, REVS } from "../../lib/khg-unit/shed-layout.ts";
import { KHG_SECTIONS } from "../../lib/khg-unit/sections.ts";
import { actStatus, dayOf, planTracker, timeIn, TRACKER } from "../../lib/khg/trackers.ts";

describe("KHG subject trackers – reading the sheets", () => {
  it("reads the trackers' date forms and keeps the status words the database has", () => {
    expect(dayOf("16-Sep-26")).toBe("2026-09-16");
    expect(dayOf("22-Oct-2026")).toBe("2026-10-22");
    expect(dayOf("10-Nov2026")).toBe("2026-11-10");
    expect(dayOf("23.11.2026")).toBe("2026-11-23");
    expect(dayOf("21-Nov-2026 (recd 03-Dec)")).toBe("2026-11-21");
    expect(dayOf("To confirm")).toBeNull();
    expect(timeIn("Added as MTG-12 04-Dec-2026 19:09")).toBe("2026-12-04T19:09:00+05:30");
    expect(actStatus("In progress")).toEqual({ status: "In Progress", note: null });
    expect(actStatus("Done")).toEqual({ status: "Completed", note: null });
    expect(actStatus("Cancelled")).toEqual({ status: "On Hold", note: "Sheet status: Cancelled" });
    expect(actStatus("To confirm")).toEqual({ status: "Not Started", note: "Sheet status: To confirm" });
  });
  it("puts the lean-to rows of the Expansion tracker under LINTU and gates from the Gate Master", () => {
    const p = planTracker(TRACKER.expansion, [
      { tab: "Gate Master", rows: [["Gate Code", "Gate Name"], ["G3", "Gate 3 – Enabling Infrastructure"]] },
      { tab: "Tracker", rows: [["Sr No", "Activity ID", "Gate", "Activity / Milestone", "Responsible Person", "Status", "Planned Finish"], ["1", "G3-01", "Gate 3 – Enabling Infrastructure", "Confirm go-ahead for the lean-to shed", "Gautam Das", "Not Started", "20-Dec-26"], ["2", "G3-05", "Gate 3 – x", "Power", "", "In Progress", ""], ["3", "MTG-9", "Invalid Activity ID", "From a meeting", "", "On Hold", ""]] },
      { tab: "Meeting Updates", rows: [["Meeting Date", "Activity ID", "Activity", "Update", "Approve"], ["16-Nov-2026", "G3-01", "x", "Agreed", "TRUE"], ["", "G3-05", "x", "No date", "TRUE"]] },
    ]);
    expect(p.subjects).toEqual(["EXPANSION", "LINTU"]);
    expect(p.gates.map((g) => `${g.subject_code} ${g.gate_code}`)).toEqual(["EXPANSION G3", "LINTU G3"]);
    expect(p.activities.map((a) => [a.subject_code, a.activity_id, a.gate_code, a.status])).toEqual([
      ["LINTU", "G3-01", "G3", "Not Started"],
      ["EXPANSION", "G3-05", "G3", "In Progress"],
      ["EXPANSION", "MTG-9", null, "On Hold"],
    ]);
    expect(p.activities[0]).toMatchObject({ responsible: "Gautam Das", planned_finish: "2026-12-20" });
    expect(p.persons).toEqual(["Gautam Das"]);
    expect(p.updates).toEqual([expect.objectContaining({ subject_code: "LINTU", meeting_date: "2026-11-16", approve: true })]);
    expect(p.skipped).toEqual({ "meeting update without a readable date": 1 });
  });
  it("cage stages go to cage work, meeting rows to activities; daily entries need date, activity, quantity, unit and rate", () => {
    const cages = planTracker(TRACKER.cages, [
      { tab: "Cage Work", rows: [["Sr No (auto)", "Cage ID", "Stage", "Work Description", "Contractor", "Responsible Person", "Start Date", "Target Date", "Status", "Done Date"], ["", "B", "Cage fabrication", "Fabrication", "Morseda", "Mohit", "11-Dec-2026", "16-Dec-2026", "In progress", ""], ["", "MTG-30", "", "Cage B handover 15-Dec-2026", "", "", "", "", "Not started", ""]] },
    ]);
    expect(cages.cageWork).toEqual([expect.objectContaining({ cage_id: "B", stage: "Cage fabrication", status: "In progress", target_date: "2026-12-16" })]);
    expect(cages.activities).toEqual([expect.objectContaining({ subject_code: "CAGES", activity_id: "MTG-30", status: "Not Started" })]);
    const lf = planTracker(TRACKER.landfill, [
      { tab: "Activities", rows: [["Activity ID", "Gate", "Activity / milestone", "Status"], ["LF03", "Gate 2 – Filling", "Fly ash filling", "In progress"]] },
      { tab: "Daily Entries", rows: [["Date", "Activity ID", "Gate", "Material / service", "Cost classification", "Supplier / contractor", "Vehicle / bill reference", "Quantity", "Unit", "Rate Rs per unit", "Separate freight Rs"], ["10-Nov2026", "LF03", "", "FLY ASH", "New expenditure", "S S ENTERPRISE", "WB33D3233", "20.2", "tonne", "190", "0"], ["", "", "", "FLY ASH", "", "", "", "", "", "", ""]] },
    ]);
    expect(lf.gates).toEqual([{ subject_code: "LANDFILL", gate_code: "G2", gate_name: "Gate 2 – Filling", covers: null }]);
    expect(lf.lfEntries).toEqual([expect.objectContaining({ entry_date: "2026-11-10", quantity: 20.2, rate: 190, freight: 0 })]);
    expect(lf.skipped).toEqual({ "daily entry missing date, activity, material, quantity, unit or rate": 1 });
  });
});

describe("Extruder tracker – discussion notes and items as its sheet names them", () => {
  it("loads every discussion point with its links, and items by Item ID", () => {
    const p = planTracker(TRACKER.extruder, [
      { tab: "Tracker", rows: [["Sr No", "Activity ID", "Gate (auto)", "Activity / Milestone", "Status"], ["1", "G1-01", "", "Screw barrel", "In Progress"]] },
      { tab: "Items Required", rows: [["Item ID", "Related Activity ID", "Gate (auto)", "Item / Requirement", "Suggested type & specification (Claude – to confirm)", "Available / actual (filled by plant)"], ["I01", "G1-01", "", "Screw barrel", "80 mm", "In stock"]] },
      { tab: "Discussion Notes", rows: [["Note ID", "Date", "Topic", "Linked Activity / Item ID", "What was discussed / decided", "Decision status", "Owner", "Next step", "Source"], ["D15", "12-Dec-2026", "Sizes", "G1-01, I01", "80/150/80 confirmed; supersedes D12", "Decided", "Nikhilesh", "PI", "MD voice note"], ["D16", "", "x", "", "No date", "", "", "", ""]] },
    ]);
    expect(p.items).toEqual([expect.objectContaining({ subject_code: "EXTRUDER", item_id: "I01", activity_id: "G1-01", specification: "80 mm", available_actual: "In stock" })]);
    expect(p.notes).toEqual([expect.objectContaining({ note_id: "D15", note_date: "2026-12-12", linked_ids: ["G1-01", "I01"], supersedes: "D12", owner: "Nikhilesh" })]);
    expect(p.skipped).toEqual({ "discussion note without a readable date": 1 });
  });
});

describe("Shed A, B, C full layout in the app", () => {
  it("draws every block and gate of the MD's Rev C2 drawing, with the points to decide and the revisions", () => {
    const html = renderToStaticMarkup(createElement(ShedPlan));
    expect(BLOCKS).toHaveLength(38);
    expect((html.match(/role="button"/g) ?? []).length).toBe(BLOCKS.length);
    expect((html.match(/<title>/g) ?? []).length).toBe(GATES.length);
    expect(html).toContain("Shed C");
    expect(REVS.at(-1)![0]).toBe("Rev C2 (trial), 13-Dec-2026");
    expect(OPEN.length).toBeGreaterThan(0);
  });
  it("every subject page shows its own tracker rows, never another subject's", () => {
    const keys = Object.fromEntries(KHG_SECTIONS.map((s) => [s.slug, (s.groups ?? []).map((g) => g.key)]));
    expect(keys).toEqual({
      "capital-goods": [],
      "shed-layout": ["LAYOUT", "EXPANSION"],
      cranes: ["LAYOUT,EXPANSION~crane"],
      "lintu-shed": ["LINTU", "EXPANSION~lean-to"],
      "land-filling": ["LANDFILL"],
      "drum-cages": ["CAGES"],
      "extruder-assembly": ["EXTRUDER"],
      "call-list": [],
    });
  });
});

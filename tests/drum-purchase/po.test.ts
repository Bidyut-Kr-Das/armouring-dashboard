import { describe, expect, it } from "vitest";
import { fillReceived, grnByItem, grnLinesOf, poLinesOf, poState, type EscRecord } from "../../lib/drum-purchase/po.ts";

const LEVELS = [{ to: "Sanjay", afterDays: 2, userId: null }, { to: "MD", afterDays: 5, userId: null }]; // as lib/escalation/matrix.ts gives a section's levels
const rec = (level: number, confirmed = false): EscRecord => ({ level, escalatedTo: LEVELS[level - 1].to, escalatedBy: "abhirup@x", escalatedAt: "2026-12-18T05:00:00.000Z", confirmedBy: confirmed ? "abhirup@x" : null, confirmedAt: confirmed ? "2026-12-18T09:00:00.000Z" : null });

describe("drum PO lines and GRN pending", () => {
  it("keeps drum items due from the financial year's start, adds up repeated lines, reads serial dates", () => {
    const lines = poLinesOf([
      ["ORDER NO", "ITEM_CODE", "ITEM_NAME", "NET_ODR_QTY", "DUEDATE"],
      ["PF26Y-1", "SP0700134", "FLANGE 43", 100, "2026-12-01T00:00:00.000Z"],
      ["PF26Y-1", "SP0700134", "FLANGE 43", 50, "2026-12-01T00:00:00.000Z"],
      ["PF25Y-9", "SP0700134", "FLANGE 43", 80, "2026-03-25T00:00:00.000Z"], // before the GRN totals start (1 Apr)
      ["PA26Y-2", "RA0100001", "ALU INGOT", 10, "2026-12-01T00:00:00.000Z"],
      ["PF26Y-3", "SP0700134", "FLANGE 43", 0, "2026-12-01T00:00:00.000Z"],
      ["PF26Y-4", "SP0700134", "FLANGE 43", 20, 46357], // 2026-12-01
    ]);
    expect(lines).toEqual([
      { poNo: "PF26Y-1", itemCode: "SP0700134", itemName: "FLANGE 43", ordered: 150, due: "2026-12-01" },
      { poNo: "PF26Y-4", itemCode: "SP0700134", itemName: "FLANGE 43", ordered: 20, due: "2026-12-01" },
    ]);
  });

  it("takes outer leggings and the packing gutka from the item list, and no other SP05 item", () => {
    const known = new Set(["SP0500069", "SP0300090"]); // dp_items whose kind is not "other"
    const rows = [
      ["ORDER NO", "ITEM_CODE", "ITEM_NAME", "NET_ODR_QTY", "DUEDATE"],
      ["PF26Y-1", "SP0500069", "OUTER LEGGING 42", 900, "2026-12-01"],
      ["PF26Y-2", "SP0300090", "PACKING GUTKA", 500, "2026-12-01"],
      ["PF26Y-3", "SP0500001", "PVC TAPE", 10, "2026-12-01"], // SP05, not drum material
    ];
    expect(poLinesOf(rows, known).map((l) => l.itemCode)).toEqual(["SP0500069", "SP0300090"]);
    expect(poLinesOf(rows)).toEqual([]);
    expect([...grnByItem([{ TNATURE: "GRNI", ITEM_CODE: "SP0500069", RECD: "300" }, { TNATURE: "GRNI", ITEM_CODE: "SP0500001", RECD: "5" }], known)]).toEqual([["SP0500069", 300]]);
    const recent = [{ TNATURE: "GRNI", VRNO: "G1", SLNO: "1", VRDATE: "2026-12-20", ITEM_CODE: "SP0300090", QTYRECD: "500", ORDER_VRNO: "PF26Y-2" }, { TNATURE: "GRNI", VRNO: "G2", SLNO: "1", VRDATE: "2026-12-20", ITEM_CODE: "SP0500001", QTYRECD: "5", ORDER_VRNO: "PF26Y-3" }];
    expect(grnLinesOf(recent, known).lines.map((g) => g.vrNo)).toEqual(["G1"]);
  });

  it("fills GRNs into the oldest due first: 150 ordered, 100 received, 50 pending", () => {
    const grn = grnByItem([
      { TNATURE: "GRNI", ITEM_CODE: "SP0700134", RECD: "60" },
      { TNATURE: "GRNI", ITEM_CODE: "SP0700134", RECD: "40" },
      { TNATURE: "PROD", ITEM_CODE: "SP0700134", RECD: "999" },
    ]);
    const open = fillReceived(
      [
        { poNo: "B", itemCode: "SP0700134", itemName: "", ordered: 150, due: "2026-12-10" },
        { poNo: "A", itemCode: "SP0700134", itemName: "", ordered: 30, due: "2026-11-01" },
      ],
      grn,
    );
    expect(open.map((p) => [p.poNo, p.received, p.pending])).toEqual([["A", 30, 0], ["B", 70, 80]]);
  });

  it("counts a GRN line on the PO it names, and on none when that PO is not in the list", () => {
    const g = grnLinesOf([
      { TNATURE: "GRNI", VRNO: "G1", SLNO: "1", VRDATE: "2026-12-20", ITEM_CODE: "SP0700134", QTYRECD: "60", ORDER_VRNO: "B" },
      { TNATURE: "GRNI", VRNO: "G2", SLNO: "1", VRDATE: "2026-12-21", ITEM_CODE: "SP0700134", QTYRECD: "150", ORDER_VRNO: "NEW" }, // PO not in the purchase history yet
      { TNATURE: "GRNI", VRNO: "G3", SLNO: "1", VRDATE: "2026-12-21", ITEM_CODE: "RA0100001", QTYRECD: "9", ORDER_VRNO: "X" }, // not drum material
      { TNATURE: "ISSI", VRNO: "I1", SLNO: "1", VRDATE: "2026-12-19", ITEM_CODE: "SP0700134", QTYRECD: "0", ORDER_VRNO: null },
    ]);
    expect(g.from).toBe("2026-12-19");
    expect(g.lines.map((l) => [l.vrNo, l.poNo, l.qty])).toEqual([["G1", "B", 60], ["G2", "NEW", 150]]);
    const lines = [
      { poNo: "A", itemCode: "SP0700134", itemName: "", ordered: 100, due: "2026-12-01" },
      { poNo: "B", itemCode: "SP0700134", itemName: "", ordered: 100, due: "2026-12-10" },
    ];
    // 250 received in all: 60 on B and 150 on NEW by name, so only 40 are left for the oldest line.
    const open = fillReceived(lines, new Map([["SP0700134", 250]]), g.lines);
    expect(open.map((p) => [p.poNo, p.received, p.pending])).toEqual([["A", 40, 60], ["B", 60, 40]]);
  });

  it("escalates a pending PO line once due + 2 days is over, to the MD once due + 5 is over without the first confirmation", () => {
    const line = { due: "2026-12-15", pending: 50 };
    const at = (today: string, records: EscRecord[] = []) => poState(line, today, LEVELS, records);
    expect(at("2026-12-15")).toMatchObject({ status: "Not due", level: null });
    expect(at("2026-12-17")).toMatchObject({ status: "Overdue", daysOverdue: 2, level: null }); // due + 2 is not over yet
    expect(at("2026-12-18")).toMatchObject({ status: "To escalate", level: 1, to: "Sanjay", daysOverdue: 3 });
    expect(at("2026-12-19", [rec(1)])).toMatchObject({ status: "Escalated, not confirmed", level: 1, to: "Sanjay" });
    expect(at("2026-12-20")).toMatchObject({ status: "To escalate", level: 1 }); // due + 5 is not over yet
    // due + 5 over: the MD, but only after the first level was raised (18-Dec here) and has not confirmed
    expect(at("2026-12-21", [rec(1)])).toMatchObject({ status: "To escalate", level: 2, to: "MD" });
    expect(at("2026-12-21")).toMatchObject({ status: "To escalate", level: 1, to: "Sanjay" }); // the MD is never the first step
    expect(at("2026-12-30")).toMatchObject({ status: "To escalate", level: 1, to: "Sanjay", daysOverdue: 15 });
    // raised late (22-Dec): Sanjay still gets the 3 days between the levels before the MD's name shows
    const late = { ...rec(1), escalatedAt: "2026-12-22T05:00:00.000Z" };
    expect(at("2026-12-24", [late])).toMatchObject({ status: "Escalated, not confirmed", level: 1 });
    expect(at("2026-12-25", [late])).toMatchObject({ status: "To escalate", level: 2, to: "MD" });
    expect(at("2026-12-30", [rec(1, true)])).toMatchObject({ status: "Confirmed", level: 1, to: "Sanjay" });
    expect(at("2026-12-22", [rec(1), rec(2)])).toMatchObject({ status: "Escalated, not confirmed", level: 2, to: "MD" });
    expect(at("2026-12-22", [rec(1), rec(2, true)])).toMatchObject({ status: "Confirmed", level: 2 });
    // GRN done: the line stands nowhere, whatever was raised
    expect(poState({ due: "2026-12-15", pending: 0 }, "2026-12-30", LEVELS, [rec(1)])).toMatchObject({ status: "Received", level: null });
  });
});

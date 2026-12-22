import { describe, expect, it } from "vitest";
import { escalations, fillReceived, grnByItem, poLinesOf } from "../../lib/drum-purchase/po.ts";
import type { NeedLine } from "../../lib/drum-purchase/netting.ts";

const S = { graceDays: 2, escalateBeforeDays: 5 };
const need = (ref: string, drums: number, readyBy: string | null, plant: NeedLine["plant"] = "kgp"): NeedLine => ({ plant, flange: "SP0700134", drums, perDrum: 2, readyBy, window: "card", ref });

describe("drum PO lines and GRN pending", () => {
  it("keeps drum items due from March, adds up repeated lines, reads serial dates", () => {
    const lines = poLinesOf([
      ["ORDER NO", "ITEM_CODE", "ITEM_NAME", "NET_ODR_QTY", "DUEDATE"],
      ["PF26Y-1", "SP0700134", "FLANGE 43", 100, "2026-12-01T00:00:00.000Z"],
      ["PF26Y-1", "SP0700134", "FLANGE 43", 50, "2026-12-01T00:00:00.000Z"],
      ["PF25Y-9", "SP0700134", "FLANGE 43", 80, "2025-12-01T00:00:00.000Z"],
      ["PA26Y-2", "RA0100001", "ALU INGOT", 10, "2026-12-01T00:00:00.000Z"],
      ["PF26Y-3", "SP0700134", "FLANGE 43", 0, "2026-12-01T00:00:00.000Z"],
      ["PF26Y-4", "SP0700134", "FLANGE 43", 20, 46357], // 2026-12-01
    ]);
    expect(lines).toEqual([
      { poNo: "PF26Y-1", itemCode: "SP0700134", itemName: "FLANGE 43", ordered: 150, due: "2026-12-01" },
      { poNo: "PF26Y-4", itemCode: "SP0700134", itemName: "FLANGE 43", ordered: 20, due: "2026-12-01" },
    ]);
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

  it("escalates when due + 2 falls after ready-by − 5, after stock is used", () => {
    const pos = [
      { poNo: "P1", itemCode: "SP0700134", itemName: "", ordered: 100, due: "2026-12-20", received: 0, pending: 100 },
      { poNo: "P2", itemCode: "SP0700134", itemName: "", ordered: 100, due: "2026-12-28", received: 0, pending: 100 },
    ];
    const rows = escalations([need("O1", 10, "2026-12-26"), need("O2", 40, "2027-01-10"), need("O3", 60, "2026-12-27"), need("O4", 5, null)], new Map([["kgp|SP0700134", 20]]), pos, S);
    const by = Object.fromEntries(rows.map((r) => [r.prodOrder, r]));
    // O1 (20 flanges) is covered by stock and left out.
    expect(by.O1).toBeUndefined();
    // O3: 120 flanges, 100 from P1 + 20 from P2 → latest due 28-Dec + 2 = 30-Dec > 22-Dec: 8 days late.
    expect(by.O3).toMatchObject({ status: "Escalate", fromPo: 120, poNos: "P1, P2", grnBy: "2026-12-30", latestAllowed: "2026-12-22", daysLate: 8 });
    // O2: 80 flanges, only 80 left on P2 → 30-Dec vs 5-Jan: on time.
    expect(by.O2).toMatchObject({ status: "On time", fromPo: 80, daysLate: -6 });
    // O4: no PO left.
    expect(by.O4).toMatchObject({ status: "No PO", fromPo: 0 });
    expect(rows[0].prodOrder).toBe("O3");
  });
});

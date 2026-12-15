import { describe, expect, it } from "vitest";
import { storePpLotTotals } from "../../lib/dhulagori/lot-sheet.ts";

const lot = (lotNo: string) => ({ lotNo, approvedByMd: true, sentToPlant: false, status: "Approved" });
const order = (prodOrder: string, lotNo: string, finish: number) => ({ prodOrder, lotNo, runOrderInLot: 1, pendingFrom: "Armouring", finishBalKm: finish, conductorBalCoreKm: 0, insulationBalCoreKm: finish * 3 });

describe("Poly Park lot totals (B9)", () => {
  it("counts an order split over lots part by part in each lot", async () => {
    const updates = new Map<string, Record<string, unknown>>();
    const db = {
      kgpOrder: { findMany: async () => [order("P126Y-01037", "PL-07", 68), order("P126Y-01100", "PL-07", 2)] },
      kgpLot: { findMany: async () => [lot("PL-07"), lot("PL-08"), lot("PL-09")], update: async ({ where, data }: { where: { lotNo: string }; data: Record<string, unknown> }) => void updates.set(where.lotNo, data) },
    };
    const sheet = [1, 2, 3].map((part, i) => ({ prodOrder: "P126Y-01037", lotNo: `PL-0${7 + i}`, runOrderInLot: 1, part, partKm: [25, 25, 18][i] }));
    await storePpLotTotals(db as never, [...sheet, { prodOrder: "P126Y-01100", lotNo: "PL-07", runOrderInLot: 2 }]);
    expect(updates.get("PL-07")).toMatchObject({ orders: 2, balanceKm: 27 });
    expect(updates.get("PL-08")).toMatchObject({ orders: 1, balanceKm: 25 });
    expect(updates.get("PL-09")).toMatchObject({ orders: 1, balanceKm: 18, insulationPendingCoreKm: 54 });
  });
});

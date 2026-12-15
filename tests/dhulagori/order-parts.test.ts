// B9 (MD 15-Dec-26) on the Club & Run screen: an order split over lots on the lot sheet is shown part by part.
import { describe, expect, it } from "vitest";
import { orderParts, splitOrders } from "../../lib/dhulagori/order-parts.ts";

describe("B9: split orders on the Poly Park Club & Run screen", () => {
  const sheet = [
    { prodOrder: "P126Y-01037", lotNo: "PL-07", runOrderInLot: 1, part: 1, partKm: 25 },
    { prodOrder: "P126Y-01037", lotNo: "PL-08", runOrderInLot: 1, part: 2, partKm: 25 },
    { prodOrder: "P126Y-01037", lotNo: "PL-09", runOrderInLot: 1, part: 3, partKm: 18 },
    { prodOrder: "P126Y-01066", lotNo: "PL-09", runOrderInLot: 2 },
  ];
  const orders = [
    { prodOrder: "P126Y-01037", lotNo: "PL-07", runOrderInLot: 1, armouringBalKm: 68, finishBalKm: 68, conductorBalCoreKm: 0, party: "LASER" },
    { prodOrder: "P126Y-01066", lotNo: "PL-09", runOrderInLot: 2, armouringBalKm: 8, finishBalKm: 8, conductorBalCoreKm: 0, party: "LASER" },
  ];
  const profiles = new Map([
    ["P126Y-01037", { prodOrder: "P126Y-01037", km: 72, leftKm: 68, stages: { ARMOURING: { done: 4, net: 72 } } }],
    ["P126Y-01066", { prodOrder: "P126Y-01066", km: 8, leftKm: 8, stages: { ARMOURING: { done: 0, net: 8 } } }],
  ]);
  const r = splitOrders(orders, profiles, orderParts(sheet));

  it("one row per part, in the part's lot, with the part's share of the balance", () => {
    expect(r.orders.map((o) => [o.prodOrder, o.lotNo, o.armouringBalKm])).toEqual([
      ["P126Y-01037 (part 1)", "PL-07", 25],
      ["P126Y-01037 (part 2)", "PL-08", 25],
      ["P126Y-01037 (part 3)", "PL-09", 18],
      ["P126Y-01066", "PL-09", 8],
    ]);
  });
  it("profiles shared the same way; the whole order is no longer listed", () => {
    expect(r.profiles.has("P126Y-01037")).toBe(false);
    expect(r.profiles.get("P126Y-01037 (part 3)")).toMatchObject({ km: 19.059, leftKm: 18, stages: { ARMOURING: { done: 1.059, net: 19.059 } } });
    expect(r.profiles.get("P126Y-01066")).toBe(profiles.get("P126Y-01066"));
  });
  it("an order the sheet does not split is left as it was", () => {
    expect(splitOrders(orders, profiles, orderParts([])).orders).toEqual(orders);
  });
});

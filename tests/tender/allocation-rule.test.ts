
import { expect, it } from "vitest";
import { planAllocation, type TenderAllocationRow } from "../../lib/tender/allocation.ts";

it("never changes what a person chose here, except for an order party", () => {
  const row = (id: string, party: string, to: string | null, x: Partial<TenderAllocationRow> = {}): TenderAllocationRow => ({ id, docketNumber: id, accountHolder: "PUJA AGARWAL", tenderPurchase: "Tender", allocatedTo: to, party, date: "2026-12-20", ...x });
  const plan = planAllocation([row("1", "a", "AKASH"), row("2", "a", "AKASH"), row("3", "a", "RITWICK", { byHand: true }), row("4", "b", "RITWICK", { byHand: true })], 0, ["AKASH", "PRITIKANA", "RITWICK"], new Set(["b"]));
  expect(plan.rows.map((r) => [r.docketNumber, r.after.allocatedTo, r.reason])).toContainEqual(["4", "PRITIKANA", "order"]);
  expect(plan.rows.find((r) => r.docketNumber === "3")).toBeUndefined();
});

it("never allocates a government utility / Laser Tender enquiry (Puja, 21-Dec-26)", () => {
  const row = (id: string, tenderPurchase: string | null, category: string | null = null): TenderAllocationRow =>
    ({ id, docketNumber: id, accountHolder: "PUJA AGARWAL", tenderPurchase, category, allocatedTo: null, party: "jakson", date: "2026-12-21" });
  const plan = planAllocation([row("L1", "Laser Tender"), row("L2", null, " LASER  TENDER "), row("P1", "Purchase")], 0, ["AKASH", "RITWICK"], new Set(["jakson"]));
  expect(plan.rows.map((r) => r.id)).toEqual(["P1"]);
});

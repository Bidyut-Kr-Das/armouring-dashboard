import { expect, test } from "vitest";
import { isCableOrConductor } from "../../lib/tender/item-masters.ts";

test("item documents master: cables, AB cables and bare conductors only (Puja, 25-Dec-26)", () => {
  for (const n of ["3 CORE X 300 SQ. MM. AL/ARM - STRIP (XLPE) - 11 KV", "ACSR : PANTHER CONDUCTOR - 200 SQ. MM. (30/7/3.00)", "4 CORE X 2.5 SQ. MM. CU/ARD - WIRE (PVC)", "3C X 95 SQMM AB CABLE"])
    expect(isCableOrConductor(n), n).toBe(true);
  for (const n of ["DRUM - 54 X 20 X 36 X 2.5", "PVC COMPOUND TYPE ST-2", "GALVANISED STEEL WIRE 4 MM"]) expect(isCableOrConductor(n), n).toBe(false);
});

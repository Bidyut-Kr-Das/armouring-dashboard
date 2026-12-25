// Inland freight per km (Puja, 16-Dec-26).
import { expect, test } from "vitest";
import { drumKey, planFreight, tonnes, type FreightLine } from "../../../lib/tender/costing/freight.ts";
import type { FreightRow } from "../../../lib/tender/costing/rules.ts";
import { isExWorks } from "../../../lib/tender/costing/run.ts";

const TODAY = "2026-12-16";
const rate = (to_pin: string, vehicle_type: string, rate_per_trip: number, rate_date = "2026-11-01"): FreightRow => ({ to_pin, vehicle_type, rate_per_trip, rate_date, abnormal: false });
const cap = [{ drum_code: "WOODEN|DRUM - 36 X 14 X 23 X 2", vehicle_type: "TRUCK-10MT", max_drums: 24 }, { drum_code: "WOODEN|DRUM - 36 X 14 X 23 X 2", vehicle_type: "TRUCK-12MT", max_drums: 28 }];
const line = (o: Partial<FreightLine> = {}): FreightLine => ({ id: "1", pin: "751001", qtyKm: 12, kmPerDrum: 0.5, drumSize: "DRUM - 36 X 14 X 23 X 2", kgPerKm: 500, ...o });

test("drum sizes match across the sheets' spellings; wood and steel do not mix", () => {
  expect(drumKey("48 X 20 X 28 X 2.25 - RDSO")).toBe(drumKey("DRUM - 48 X 20 X 28 X 2.25 - RDSO", "WOODEN"));
  expect(drumKey("CORRUGATED DISPATCH STEEL DRUM 2500 X 1500 X 1400", "STEEL")).toBe(drumKey("STEEL DRUM - 2500 X 1500 X 1400", "STEEL"));
  expect(drumKey("64*24*32*3")).toBe("W64x24x32x3");
  expect(drumKey("COIL")).toBeNull();
  expect([tonnes("TRUCK-12MT"), tonnes("TRUCK"), tonnes("BY-COURIER")]).toEqual([12, null, null]);
});

test("a full truck gives truck rate / (drums per truck x km per drum)", () => {
  const r = planFreight([line()], [rate("751001", "TRUCK-10MT", 24000)], cap, TODAY).get("1")!;
  expect(r.perKm).toBe(24000 / (24 * 0.5));
});

test("a small order pays the whole truck; two lines to one PIN share it", () => {
  const rates = [rate("751001", "TRUCK-10MT", 24000)];
  expect(planFreight([line({ qtyKm: 6 })], rates, cap, TODAY).get("1")).toMatchObject({ perKm: 4000, note: expect.stringContaining("50% full") });
  const two = planFreight([line({ qtyKm: 6 }), line({ id: "2", qtyKm: 6 })], rates, cap, TODAY);
  expect([two.get("1")!.perKm, two.get("2")!.perKm]).toEqual([2000, 2000]);
});

test("cheapest vehicle, +5% on an old rate, cable weight limits the drums, the PIN's own history before a near one", () => {
  expect(planFreight([line()], [rate("751001", "TRUCK-10MT", 24000), rate("751001", "TRUCK-12MT", 18000)], cap, TODAY).get("1")!.note).toContain("TRUCK-12MT");
  expect(planFreight([line()], [rate("751001", "TRUCK-10MT", 24000, "2026-01-01")], cap, TODAY).get("1")!.perKm).toBe(2100);
  // 2,000 kg/km x 0.5 km = 1 t a drum: 10 drums on a 10 t truck, 24 drums = 3 trucks
  expect(planFreight([line({ kgPerKm: 2000 })], [rate("751001", "TRUCK-10MT", 24000)], cap, TODAY).get("1")!).toMatchObject({ perKm: 6000, note: expect.stringContaining("10 per truck (by cable weight)") });
  expect(planFreight([line()], [rate("751001", "TRUCK-12MT", 90000), rate("751099", "TRUCK-10MT", 100)], cap, TODAY).get("1")!.note).toContain("TRUCK-12MT");
});

test("no history or no drums-per-truck figure: to be confirmed, never a guess", () => {
  expect(planFreight([line({ pin: "110001" })], [rate("751001", "TRUCK-10MT", 1)], cap, TODAY).get("1")).toMatchObject({ perKm: null, note: expect.stringContaining("no freight history") });
  expect(planFreight([line({ drumSize: "DRUM - 99 X 14 X 23 X 2" })], [rate("751001", "TRUCK-10MT", 1)], cap, TODAY).get("1")).toMatchObject({ perKm: null, note: expect.stringContaining("drums-per-truck") });
});

test("ex-works terms", () => {
  expect([isExWorks("Ex-Works, 20%Adv & Bal against PI"), isExWorks("FOR site basis"), isExWorks("Ex works, FOR extra"), isExWorks("for 30 days, ex-works")]).toEqual([true, false, false, true]);
});

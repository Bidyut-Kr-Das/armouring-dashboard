// Inland freight per km (Puja, 16-Dec-26).
import { expect, test } from "vitest";
import { drumKey, planFreight, tonnes, type FreightLine } from "../../../lib/tender/costing/freight.ts";
import type { FreightRow } from "../../../lib/tender/costing/rules.ts";
import { draftCosting, isExWorks, readCostingRuns, saveTypedInputs } from "../../../lib/tender/costing/run.ts";
import { processPending } from "../../../lib/tender/pending.ts";
import { freshDb } from "./_db.ts";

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

test("in the costing: freight is in the price, ex-works has none, and an old costing with a PIN is made again once", async () => {
  const db = await freshDb();
  await db.query(`INSERT INTO enquiry (docket_no) VALUES ('ENQ-1')`);
  await db.query(`INSERT INTO enquiry_item (docket_no, propose_erp_item, qty, unit, gst_pct, mfg_pct, prof_pct, destination_pin_code) VALUES ('ENQ-1', 'CABLE@FA1', 12, 'KMS', 0.18, 0.1, 0, '751 001')`);
  await db.query(`INSERT INTO rm_rate (rate_date, rm_name, rate, rate_unit, source_tab) VALUES ('2026-12-15', 'Alumimium', 300, NULL, 'DAILY RM RATES')`);
  await db.query(`INSERT INTO freight_rate (to_pin, vehicle_type, rate_per_trip, rate_date, abnormal) VALUES ('751001', 'TRUCK-10MT', 24000, '2026-11-01', false), ('751001', 'TRUCK-10MT', 5, '2026-11-01', true)`);
  await db.query(`INSERT INTO drums_per_truck (drum_code, vehicle_type, max_drums) VALUES ('WOODEN|DRUM - 36 X 14 X 23 X 2', 'TRUCK-10MT', 24)`);
  await db.query(`INSERT INTO sheet_snapshot (sheet_key, tab_name, row_no, data) VALUES ('CIRCULARS', 'STD DRUM MAP', 1, '{"ITEM CODE":"FA1","DRUM CODE":"MD5","STD LENGTH (M)":"500"}'), ('CIRCULARS', 'STD DRUM COST', 1, '{"DRUM CODE":"MD5","DRUM SIZE":"DRUM - 36 X 14 X 23 X 2","DRUM COST PER DRUM (Rs)":"1420"}')`);
  const id = (await db.query(`SELECT id::text AS id FROM enquiry_item`)).rows[0].id;
  await saveTypedInputs(db, id, { layers: [{ rm_name: "Alumimium", kg: 500 }], pct: {}, drum_per_km: null }, "t");
  await draftCosting(db, "ENQ-1", "t", TODAY);
  const read = async () => (await readCostingRuns(db, "docket_no", "ENQ-1"))[0];
  const a = (await read()).items[0];
  expect(Number(a.freight)).toBe(2000);
  expect(Number(a.price_ex_gst)).toBe(Number(a.ex_works) + 2000);

  // a run made before freight was worked out carries the old note: picked up once, then left alone
  const day = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
  expect((await processPending(db, { today: day })).done).toBe(0);
  await db.query(`UPDATE item_costing SET breakdown = jsonb_set(breakdown, '{warnings}', '["freight per unit = 0 (OPEN_QUESTIONS Q10)"]')`);
  expect((await processPending(db, { today: day })).costed).toBe(1);
  expect((await processPending(db, { today: day })).done).toBe(0);

  await db.query(`UPDATE enquiry SET terms_conditions_1 = 'Ex-Works, 20% advance'`);
  await draftCosting(db, "ENQ-1", "t", TODAY);
  const b = (await read()).items[0];
  expect(Number(b.freight)).toBe(0);
  expect(b.warnings.join()).toContain("ex-works offer");
});

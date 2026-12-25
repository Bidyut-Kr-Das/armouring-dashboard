// A party's target price: the ask, the same offer at today's RM rates, the approval (Puja, 16-Dec-26).
import { expect, test, vi } from "vitest";
process.env.TZ = "UTC";

import type { MessagesClient } from "../../lib/tender/mail-extract.ts";
import type { TeamSheet } from "../../lib/tender/costing/team-sheet.ts";
import { ratesFromGrid, readTarget, reviseOffer, TARGET_HINT } from "../../lib/tender/target-offer.ts";

vi.setConfig({ testTimeout: 60_000 });

const STATUS = "has received revised quotation, wants to finalise if rate is within 65-67lacs excluding FOR & GST // no response on 15/12/26 // L1 price 58lacs FOR inclusive GST excluded";
const reading = { is_target: true, low: 65, high: 67, unit: "lakh", basis: "order_total", terms: "excluding FOR & GST", asks_payment_terms: false, quote: "wants to finalise if rate is within 65-67lacs" };
const client = (a: object = reading) => ({ messages: { parse: vi.fn(async () => ({ stop_reason: "end_turn", parsed_output: a })) } }) as unknown as MessagesClient;

test("the target is read in rupees; a figure or quote that is not in the note is not a target", async () => {
  expect(TARGET_HINT.test(STATUS.split("//")[0])).toBe(true);
  expect(await readTarget(client(), STATUS)).toMatchObject({ low: 6500000, high: 6700000, basis: "order_total" });
  expect(await readTarget(client({ ...reading, low: 60 }), STATUS)).toBeNull();
  expect(await readTarget(client({ ...reading, quote: "match 65-67lacs please" }), STATUS)).toBeNull();
  expect(await readTarget(client({ ...reading, is_target: false }), STATUS)).toBeNull();
});

const pct = { extra: 0, mfg: 0.12, prof: 0, intt: 0, insp: 0.0025, ttr: 0 };
// ENQ-21975, 3.5C x 300, from the costing team's own sheet of 12-Nov-26
const item = { itemCode: "FA1100006", erpName: "3.5 CORE X 300 SQ. MM. AL/ARD - STRIP (XLPE)", exWorks: 1427960, freight: 0, priceExGst: 1427960, qty: 4, unit: "KMS", drumType: "WOOD", drumPerKm: 50240, rmTotal: 1271784.5, stdLength: 500, pct,
  rms: [{ group: "", name: "Alumimium", rate: 347, kg: 2835 }, { group: "", name: "LT-XLPE", rate: 150, kg: 430 }, { group: "", name: "PVC Type ST-2", rate: 90, kg: 245 }, { group: "", name: "Galvanised Steel Flat Strip", rate: 96.75, kg: 914 }, { group: "", name: "FRLSH PVC Type ST-2", rate: 90, kg: 698 }] };
const sheet: TeamSheet = { tab: "x", baseDate: "2026-11-12", items: [item] };
const rates = (o: Record<string, number>) => new Map(Object.entries(o).map(([k, rate]) => [k, { rate, date: "2026-12-16" }]));

test("only the RM rates are revised: weights, drum and percentages as in the team's sheet", () => {
  const o = reviseOffer(sheet, rates({ aluminium: 316, ltxlpe: 150, pvctypest2: 90, galvanisedsteelflatstrip: 96.75, frlshpvctypest2: 90 }));
  expect(o.items[0].revised).toBe(Math.round((1427960 - 2835 * 31 * 1.12 * 1.0025) / 10) * 10);
  expect(o).toMatchObject({ offeredTotal: 5711840, notes: [], rateDate: "2026-12-16" });
  expect(o.rmTotal).toBeCloseTo((1271784.5 - 2835 * 31) * 4, 0);
  const none = reviseOffer(sheet, rates({}));
  expect([none.revisedTotal, none.notes.length]).toEqual([none.offeredTotal, 5]); // unknown rates are kept and named
});

test("rates straight from the sheet: newest on or before today, blanks carried forward", () => {
  const r = ratesFromGrid([["DATE", "Alumimium", "Copper"], ["14-Dec-2026", "326", "1,186"], ["16-Dec-2026", "316", ""], ["17-Dec-2026", "1", "1"]], "2026-12-16");
  expect([r.get("aluminium"), r.get("copper")]).toEqual([{ rate: 316, date: "2026-12-16" }, { rate: 1186, date: "2026-12-14" }]);
});

// ENQ-21945, 16-Dec-26: the reply to an ordinary follow-up was skipped, and its figure has no unit
const BARE = "HE WANTS REVISED PRICE ALONGWITH PAYMENT TERMS  BY TODAY ; TARGET PRICE 84 (FOR)";
const bare = { is_target: true, low: 84, high: 84, unit: null, basis: null, terms: "FOR", asks_payment_terms: true, quote: "TARGET PRICE 84 (FOR)" };

test("a bare figure is kept as written, also when the AI guesses a unit", async () => {
  for (const unit of [null, "rupees", "lakh"]) expect(await readTarget(client({ ...bare, unit, basis: "order_total" }), BARE)).toMatchObject({ low: 84, high: 84, basis: "other", noUnit: true, paymentTerms: true });
});

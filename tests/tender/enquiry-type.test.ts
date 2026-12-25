// Blank enquiry types filled by the app (Puja, 16-Dec-26).
import { expect, test, vi } from "vitest";
import { isTenderParty, typeFromWords } from "../../lib/tender/enquiry-type.ts";

vi.setConfig({ testTimeout: 60_000 });

const type = (s: string, h = {}, p = "") => typeFromWords(s, h, p)?.type ?? null;

test("the subject's own words settle the type; an RFQ alone does not", () => {
  for (const s of ["Create the docket |2026_UPCLC_102365_1 | SE-UPCL Corporate", "GEM/2026/B/8169421", "2026_REFHQ_192398_1", "Tender Enquiry No.: CC27FK005"]) expect(type(s)).toBe("Laser Tender");
  for (const s of ["Purchase Enquiry of LT AB Cable for LT Extension Work-Reg.", "PURCHASE REQUIREMENT FOR AB CABLE -UNDER RDSS PROJECT"]) expect(type(s)).toBe("Purchase");
  expect(type("Tender Enquiry of UG Cable for Development of External Electrification")).toBe("Tender");
  expect(type("Tender enquiry of Cable for CESC", {}, "LASER POWER & INFRA LTD.")).toBe("Laser Tender");
  expect(type("BUDGETORY QUOTE : HT XLPE POWER CABLE")).toBe("Budgetary");
  expect(type("TENDER ENQUIRY- FOR PURCHASE CABLES RAJASTHAN DISCOM")).toBe("Tender");
  for (const s of ["RFQ - Conductor for TPSODL", "Requesting Quotation For Cables", "", "Enquiry Test Mail"]) expect(type(s)).toBeNull();
});

test("a utility's record settles a bare tender number; an EPC's record, or a short one, does not", () => {
  expect(type("208/PR/JBVNL/2026-27", { "Laser Tender": 9, Tender: 1 })).toBe("Laser Tender");
  expect(type("RFQ for cables", { Purchase: 20 })).toBeNull();
  expect(isTenderParty({ "Laser Tender": 2 })).toBe(false);
  expect(isTenderParty({ "Laser Tender": 3, Tender: 1 })).toBe(false);
});

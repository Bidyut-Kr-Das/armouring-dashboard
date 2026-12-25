// A docket's two parts, cable (C) and conductor (CO): what a line's own words settle (user, 24-Dec-26).
import { expect, test, vi } from "vitest";
import { partFromWords } from "../../lib/tender/part.ts";
vi.setConfig({ testTimeout: 60_000 });

test("an ERP item name settles the part: a bare conductor by its family, every other item is a cable", () => {
  for (const erp of ["ACSR PANTHER CONDUCTOR (30/7/3.00)@FA1", "AAAC : RABBIT CONDUCTOR (7/3.15)", "AAC ANT", "HTLS ZEBRA CONDUCTOR", "AL-59 ACS CONDUCTOR 158 SQ.MM."]) expect(partFromWords({ erp })).toBe("CO");
  for (const erp of ["3.5 CORE X 300 SQ. MM. AL ARMD XLPE 1.1 KV@FA2", "AB CABLE 3CX50+1X35 (AAAC MESSENGER)", "COVERED CONDUCTOR - 1 CORE X 80 SQ. MM. (AAAC) - 11 KV@FA2900034"]) expect(partFromWords({ erp })).toBe("C");
});

test("without an ERP name the party's words are read: cable words win over a conductor family", () => {
  expect(partFromWords({ party: "ACSR ZEEBRA Conductor confirm to IS:398-5-1992" })).toBe("CO");
  expect(partFromWords({ party: "ACSS ZEBRA HTLS CONDUCTOR" })).toBe("CO");
  expect(partFromWords({ party: "LT AB Cable 3x50 with AAAC messenger" })).toBe("C");
  expect(partFromWords({ party: "4C x 35 mm2 Aluminum Conductor XLPE Insulated PVC Sheathed" })).toBe("C");
  expect(partFromWords({ party: "3 core 300 sq.mm 11 KV HT" })).toBe("C");
  expect(partFromWords({ party: "ACSR Dog, galvanised steel core" })).toBe("CO");
});

test("the Conductor column helps; words that settle nothing leave the line to the AI", () => {
  expect(partFromWords({ party: "Panther", conductor: "ACSR" })).toBe("CO");
  expect(partFromWords({ party: "95 sqmm", conductor: "AL / AAAC BARE MESSENGER" })).toBe("C");
  expect(partFromWords({ party: "150 sqmm", conductor: "CU" })).toBe("C");
  expect(partFromWords({ party: "GS Buried Earth Conductor (BEC)-20MM Dia" })).toBeNull();
  expect(partFromWords({ party: "150 sqmm Copper (Main Mat)" })).toBeNull();
});

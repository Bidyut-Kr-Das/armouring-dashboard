import { describe, expect, it } from "vitest";
import { conductorStrands } from "../../lib/tender/conductor.ts";
import { conductorCsd } from "../../lib/tender/csd.ts";

describe("bare conductors (Puja, 16-Dec-26: drum drawing failed on ACSR Panther, 'cable OD unknown')", () => {
  it("OD and stranding from the ERP name, else the IS 398 table", () => {
    expect(conductorStrands("ACSR CONDUCTOR : PANTHER CONDUCTOR (30/7/3.00)")).toMatchObject({ alN: 30, stN: 7, od: 21 });
    expect(conductorStrands("ACSR : WOLF CONDUCTOR")).toMatchObject({ od: 18.13, ref: "IS 398-2, ACSR WOLF" });
    expect(conductorStrands("ACSR : DOG CONDUCTOR")?.od).toBe(14.15);
    expect(conductorStrands("AAAC : PANTHER CONDUCTOR (37/3.15)")).toMatchObject({ stN: 0, od: 22.05 });
    expect(conductorStrands("3C X 300 SQ MM AL XLPE CABLE")).toBeNull();
  });
  it("CSD on the Laser drawing sheet: logo, title block, DRG NO. = ERP code", () => {
    const st = conductorStrands("ACSR CONDUCTOR : PANTHER CONDUCTOR (30/7/3.00)")!;
    const html = conductorCsd(st, { docket: "19740", item: "ACSR CONDUCTOR : PANTHER CONDUCTOR (30/7/3.00)", code: "FC3700003", date: "2026-12-16" }).svg;
    for (const t of ["FC3700003", "LASER POWER &amp; INFRA LIMITED", "Designed by-", "Edition-", "ALL DIMENSIONS ARE IN MM", "GALVANISED STEEL WIRE 7 / 3.00 MM"]) expect(html).toContain(t);
    expect(html).not.toContain("to be filled");
  });
});

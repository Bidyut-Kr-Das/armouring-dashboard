import { describe, expect, it } from "vitest";
import { chooseDrum, drumCapacity, drumSvg } from "../../lib/tender/drum-drawing.ts";
import { parseDrumSize } from "../../lib/tender/costing/export.ts";

describe("drum drawing (Puja, 16-Dec-26; DRUM_CAPACITY_STANDARD 14-Dec-26)", () => {
  it("capacity by 50 mm freeboard and 95 % winding efficiency", () => {
    const drum = parseDrumSize("48x14x36x2.25")!;
    const c = drumCapacity(drum, 15.4);
    // n = floor((1219.2 - 355.6 - 100) / 30.8) = 24; m = floor(914.4 / 15.4) = 59
    expect([c.layers, c.turns]).toEqual([24, 59]);
    expect(c.capacityM).toBeGreaterThan(3000);
  });
  it("standard drum when it holds the length, else the smallest that does; a tender drum is kept and the length flagged", () => {
    const masters = [{ code: "A", size: "36x12x24x2", drum: parseDrumSize("36x12x24x2")! }, { code: "B", size: "60x24x40x2.5", drum: parseDrumSize("60x24x40x2.5")! }];
    expect(chooseDrum(masters, 40, 500, { standard: "A" }).fit?.code).toBe("B");
    const fixed = chooseDrum(masters, 40, 5000, { fixed: "36x12x24x2" });
    expect(fixed.fit?.holds).toBe(false);
    expect(fixed.note).toMatch(/reconsider the length per drum/);
    const svg = drumSvg(chooseDrum(masters, 40, 500, {}).fit!, { docket: "ENQ-1", item: "x", od: 40, lengthM: 500, note: "n", date: "2026-12-16" });
    expect(svg).toContain("GENERAL ARRANGEMENT (GA) DRAWING OF DRUM");
    expect(svg).not.toMatch(/(sal|teak|pine|hard ?wood|soft ?wood|plywood)/i);
  });
});

// Shed A, B, C full layout app: the pure logic of the port (name fitting, info box, zoom, revision lists) and that the
// typed-in data stays the drawing the "All blocks" shared table lists. No network, no live sheet.
import { describe, expect, it } from "vitest";
import {
  B, baseWidth, blockOf, CL, CRANE_BAYS, CX, GATES, GRID_LINES, gridX, H, infoOf, nameLines, OPEN, portals, REVS, revsNewestFirst, revTag,
  scrollLeftFor, zoomFit, zoomIn, zoomOut, type Block,
} from "../../../lib/khg/apps/shed-layout.ts";
import { BLOCKS as TABLE_BLOCKS, GATES as OLD_GATES, OPEN as OLD_OPEN, REVS as OLD_REVS } from "../../../lib/khg-unit/shed-layout.ts";

describe("shed-layout: data as typed in the source", () => {
  it("has the source's blocks, gates, open points and revisions", () => {
    expect(B).toHaveLength(38);
    expect(GATES).toHaveLength(8);
    expect(OPEN).toHaveLength(9);
    expect(REVS).toHaveLength(6);
    expect(new Set(B.map((b) => b[0])).size).toBe(B.length); // ids are the selection key
    expect(B.every((b) => "mscnxp".includes(b[7]))).toBe(true);
    expect(GATES.filter((g) => g[5] === 1).map((g) => g[4])).toEqual(["Rod gate (new)", "Dispatch gate (new)"]);
  });

  it("is the same drawing the shared table khg-shed-blocks lists", () => {
    expect(B).toEqual(TABLE_BLOCKS);
    expect(GATES).toEqual(OLD_GATES);
    expect(OPEN).toEqual(OLD_OPEN);
    expect(REVS).toEqual(OLD_REVS);
  });
});

describe("shed-layout: drawing", () => {
  it("places column grid 1 at the far end of Shed C and 15 at the Shed B wall", () => {
    expect(gridX(1)).toBeCloseTo(CX + CL, 6);
    expect(gridX(15)).toBeCloseTo(CX, 6);
  });

  it("runs grid lines H and L through Sheds A and B too, C and F only in Shed C", () => {
    expect(GRID_LINES.map(([y, x1]) => [y, x1])).toEqual([[12.318, CX], [34.318, CX], [H, 0], [56.318, 0]]);
  });

  it("prints the crane label without its bay", () => {
    expect(CRANE_BAYS.map((c) => c[2])).toEqual(["5 T crane", "15 T crane"]);
  });

  it("fits a short name on one line at the largest size", () => {
    const b = blockOf("C7")!; // 80 m long
    expect(nameLines(b)).toEqual([{ text: "Sheathing line 150/200 mm (inner + outer)", y: 14 + 6.5 / 2 + 0.6, size: "1.75" }]);
  });

  it("splits a long name in two lines near the middle", () => {
    const b = blockOf("A2")!; // 13 × 4.5 m at y 49.5
    const lines = nameLines(b);
    const fs = 12 / (0.56 * 18);
    expect(lines.map((l) => l.text)).toEqual(["XLPE compound feed", "(6.4 m floor)"]);
    expect(lines.map((l) => l.size)).toEqual(["1.19", "1.19"]);
    expect(lines[0].y).toBeCloseTo(49.5 + 2.25 - 0.3, 6);
    expect(lines[1].y).toBeCloseTo(49.5 + 2.25 + fs + 0.1, 6);
  });

  it("prints only the id when the two lines do not fit either (A1, C9)", () => {
    expect(nameLines(blockOf("A1")!)).toEqual([{ text: "A1", y: 50 + 4 + 0.6, size: "1.6" }]);
    expect(nameLines(blockOf("C9")!)[0].text).toBe("C9");
  });

  it("prints only the id when the block is too small for its name", () => {
    const thin: Block = ["Z1", "A very long name that cannot fit in here at all", "C", 0, 0, 6, 2, "s", ""];
    expect(nameLines(thin)).toEqual([{ text: "Z1", y: 1.6, size: "1.6" }]);
    // deep enough but far too narrow: still the id
    expect(nameLines(["Z2", "A very long name that cannot fit in here at all", "C", 0, 0, 3, 8, "s", ""])[0].text).toBe("Z2");
  });

  it("draws two rails and four portals on C9, none without it", () => {
    const p = portals();
    expect(p.rails).toEqual([{ x: 177, y1: 14.5, y2: 32 }, { x: 184, y1: 14.5, y2: 32 }]);
    expect(p.boxes).toEqual([{ x: 175.5, y: 16 }, { x: 182.5, y: 18 }, { x: 175.5, y: 25 }, { x: 182.5, y: 27 }]);
    expect(portals(B.filter((b) => b[0] !== "C9"))).toEqual({ rails: [], boxes: [] });
  });
});

describe("shed-layout: info box and lists", () => {
  it("shows id, name, bay, size and note of a tapped block", () => {
    expect(infoOf(blockOf("C9")!)).toEqual({
      title: "C9 · 4200 travelling portals (4) on 2 rails",
      meta: "C · C–F · 13 × 18.5 m",
      note: "Armouring take-up and sheathing pay-off face to face; portals shift only when a length is complete. Never lifted by crane.",
    });
    expect(infoOf(blockOf("B5")!).note).toBe("");
    expect(blockOf("nope")).toBeUndefined();
  });

  it("tags the header with the latest revision and lists revisions newest first", () => {
    expect(revTag()).toBe("Rev C2 (trial), 13-Dec-2026 · draft for discussion");
    expect(revTag([])).toBe("");
    expect(revsNewestFirst().map((r) => r[0])).toEqual(["Rev C2 (trial), 13-Dec-2026", "Rev C1, 13-Dec-2026", "Rev C, 13-Dec-2026", "Rev B, 13-Dec-2026", "Rev B, 13-Dec-2026", "Rev A, 13-Dec-2026"]);
    expect(REVS[0][0]).toBe("Rev A, 13-Dec-2026"); // the stored order is not changed
  });
});

describe("shed-layout: zoom", () => {
  it("steps by 1.3 between 0.4 and 3", () => {
    expect(zoomIn(1)).toBeCloseTo(1.3, 6);
    expect(zoomIn(2.9)).toBe(3);
    expect(zoomOut(1)).toBeCloseTo(1 / 1.3, 6);
    expect(zoomOut(0.45)).toBe(0.4);
  });

  it("is 1400 px wide at zoom 1, or the canvas when wider; Fit shows the whole drawing", () => {
    expect(baseWidth(390)).toBe(1400);
    expect(baseWidth(1800)).toBe(1800);
    expect(zoomFit(350)).toBe(0.25);
    expect(zoomFit(1800)).toBe(1);
  });

  it("scrolls a tapped block to the middle of the canvas, never left of the start", () => {
    const c9 = blockOf("C9")!; // x 174
    expect(scrollLeftFor(c9, 1400, 390)).toBeCloseTo((180 * 1400) / 214 - 195, 6);
    expect(scrollLeftFor(blockOf("A1")!, 1400, 390)).toBe(0);
  });
});

import { describe, expect, it } from "vitest";
import { sectionOf } from "../lib/khg-unit/data.ts";
import { KHG_SECTIONS } from "../lib/khg-unit/sections.ts";
import { stages } from "../lib/nav.ts";

describe("Cable mfg unit new (Puja 14-Dec-26)", () => {
  it("has the eight sub-heads in her order, each with its section of the brief", () => {
    expect(KHG_SECTIONS.map((s) => s.label)).toEqual(["Capital goods purchase", "Shed A/B/C layout", "Cranes", "Lintu shed", "Land filling and barricading", "Drum storage cages", "Extruder assembly", "Call list"]);
    for (const s of KHG_SECTIONS) expect(sectionOf(s.no)?.lines.length).toBeGreaterThan(0);
  });
  it("sits in Production right below Factory home, other tabs unchanged", () => {
    const labels = (p: "kgp" | "dhulagori") => stages(p).find((s) => s.key === "production")!.subs.map((t) => t.label);
    expect(labels("kgp")).toEqual(["Cards", "Club & Run", "Drum purchase", "PPC", "Material in", "Steel to bobbin", "Factory home", "Cable mfg unit new"]);
    expect(labels("dhulagori")).not.toContain("Cable mfg unit new"); // Kharagpur only (user, 14-Dec-26)
  });
});

import { describe, expect, it } from "vitest";
import rules from "../../prisma/data/polypark_cards_v5_rules.json" with { type: "json" };
import { cardsFor, shownNo } from "../../lib/cards/v5/render";

describe("Poly Park taping card (MD 15-Dec-26)", () => {
  it("taping is its own card 6A after HT insulation; Kharagpur keeps its 8 cards", () => {
    expect(cardsFor("dhulagori").map((c) => c.shown ?? String(c.no))).toEqual(["1", "2", "3", "4", "5", "6", "6A", "7", "8"]);
    expect(cardsFor("dhulagori").find((c) => c.no === 6)!.label).toBe("HT Insulation");
    expect(shownNo("dhulagori", 61)).toBe("6A");
    expect(cardsFor("kgp").map((c) => c.no)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });
  it("the Sioplas section has no taping machines; the taping machines are in their own section", () => {
    const sioplas = rules.sections.find((s) => s.section === "Sioplas")!;
    expect(sioplas.groups).toEqual(["Sioplas"]);
    expect(rules.sections.find((s) => s.cardNo === 61)!.groups).toEqual(["Taping"]);
    expect(rules.machines.filter((m) => m.group === "Taping").every((m) => m.section === "Taping")).toBe(true);
  });
});

// MD 22-Dec-26 (hard rule): priority comes ONLY from Club & Run – lot run order, then the order inside the lot. The
// planner code and its md block hold general machine rules only, never a party, an order number or a fixed date.
// A new priority is given by changing the run order in Club & Run, never by code. This test fails if one comes back.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CARD3_ROUTES } from "../../lib/cards/no3/adapter.ts";

const files = ["lib/cards/no3/plan.ts", "lib/cards/no3/adapter.ts", "lib/cards/no3/input.ts", "lib/cards/no3/rows.ts", "lib/cards/no3/checks.ts", "lib/cards/no3/ms11.ts"];
// Code only: comments may name the history.
const code = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");

describe("No order, party or date priority in the Kharagpur card planner (MD 22-Dec-26)", () => {
  it("keeps only general switches in md", () => {
    for (const k of Object.keys(CARD3_ROUTES.md)) expect(["dec10", "dec11", "notToRun", "ruleI"], `md.${k} is not a general switch`).toContain(k);
    expect(CARD3_ROUTES).not.toHaveProperty("htSeq");
    expect(CARD3_ROUTES).not.toHaveProperty("acsr");
  });
  for (const f of files) {
    it(`${f} names no order, party or date`, () => {
      const c = code(f);
      expect(c, "production order number").not.toMatch(/P[17]26Y-\d{5}/);
      expect(c, "order number as text, e.g. \"312\"").not.toMatch(/["'`]\d{3}["'`]/);
      expect(c, "lot number").not.toMatch(/["'`]PL-\d+["'`]/);
      expect(c, "fixed calendar date").not.toMatch(/["'`]20\d\d-\d\d-\d\d["'`]/);
      expect(c, "party name").not.toMatch(/Adani|G\.R\. Infra|Montecarlo|TPCODL|Jakson|Gupta|DTC|Shrachi|Elhard|Nucon|Noida/i);
      expect(c, "order-specific priority field").not.toMatch(/prio(Party|Lots|17)|ms14First|skip1Order|skip10CoreAfter|acsrFirst|laying5|htSeq\b/);
    });
  }
});

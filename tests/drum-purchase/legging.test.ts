import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { AUTO_SOURCE } from "../../lib/drum-purchase/auto.ts";
import { matchItem } from "../../lib/drum-purchase/data.ts";
import { parseLegging } from "../../lib/drum-purchase/flange.ts";

const item = (code: string, name: string, kind: string) => ({ code, name, kind, dia: null, thick: null, c: null, seg: 0 });
const ITEMS = [
  item("SP0700330", "INNER LEGGING 32 x 30 MM HARD", "inner_batten"),
  item("SP0700331", "INNER LEGGING 36 x 22 MM HARD", "inner_batten"),
  item("SP0700011", "INNER LEGGING 23X1", "inner_batten"),
  item("SP0700328", "INNER LEGGING 23 X 22 MM HARD", "inner_batten"),
  item("SP0500069", 'OUTER LEGGING 42" X 22 MM HARD', "outer_batten"),
  item("SP0500093", 'OUTER LEGGING 36" X 22 MM HARD', "outer_batten"),
  item("SP0300027", "WOODEN PACKING GUTKA", "gutka"),
];

describe("leggings are recognised whatever the spelling", () => {
  it("reads inner / outer, plank length and thickness", () => {
    expect(parseLegging("INNER LEGGINGS 32X30 MM HARD")).toEqual({ kind: "inner_batten", len: 32, thick: 30 });
    expect(parseLegging("INNER LEGGING 36' * 22 MM HARD")).toEqual({ kind: "inner_batten", len: 36, thick: 22 });
    expect(parseLegging('OUTER LEGGING 42" X 22 MM HARD(SP0500069)')).toEqual({ kind: "outer_batten", len: 42, thick: 22 });
    expect(parseLegging("WOODEN PACKING GUTKA")).toBeNull();
    expect(parseLegging("Wooden Scrap (LEGGINGS)")).toBeNull(); // no size: not an item to match
  });

  it("matches a requisition's legging to the one item of that kind and size", () => {
    expect(matchItem("INNER LEGGINGS 32X30 MM HARD", ITEMS)).toBe("SP0700330");
    expect(matchItem("INNER LEGGING 36' * 22 MM HARD", ITEMS)).toBe("SP0700331");
    expect(matchItem('OUTER LEGGING 42" X 22 MM HARD(SP0500069)', ITEMS)).toBe("SP0500069");
    expect(matchItem("OUTER LEGGINGS 36X22", ITEMS)).toBe("SP0500093"); // not the inner 36 x 22
    expect(matchItem("INNER LEGGING 23 X 22", ITEMS)).toBe("SP0700328"); // not 23X1
    expect(matchItem("INNER LEGGING 40 X 22", ITEMS)).toBeNull(); // no such item
    expect(matchItem("wooden  packing gutka", ITEMS)).toBe("SP0300027"); // anything else: its exact name
  });
});

describe("migrations", () => {
  // The CHECK of 12-Dec-26 refused source 'auto', so no system indent was ever saved.
  it("the requisition source CHECK accepts the source the system indents are saved with", () => {
    const dir = "prisma/migrations";
    const checks = readdirSync(dir).sort().flatMap((m) => {
      try {
        return [...readFileSync(`${dir}/${m}/migration.sql`, "utf8").matchAll(/"dp_requisitions_source_check"\s+CHECK \("source" IN \(([^)]*)\)\)/g)].map((x) => x[1]);
      } catch {
        return []; // migration_lock.toml
      }
    });
    expect(checks.at(-1)).toContain(`'${AUTO_SOURCE}'`);
  });
});

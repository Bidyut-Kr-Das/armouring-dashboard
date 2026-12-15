import { afterAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import type { Db } from "../../lib/tender/sql";
import { copyCosting, costingPatch, type CostingRow } from "../../lib/tender/costing-copy";
import { schemaSql } from "./_schema";

const row = (docketNumber: string, over: Partial<CostingRow> = {}): CostingRow => ({
  docketNumber, attachmentUrl: null, cvaValue: null, proposedErpItemName: null, proposedQty: null, priceBasis: null, aluminiumPrice: null, aluminiumAlloyPrice: null,
  copperTapePrice: null, extrudedSemiconductivePrice: null, htXlpePrice: null, pvcTypeSt2Price: null, galvanisedSteelFlatStripPrice: null, fillerPrice: null, ...over,
});

describe("costing copy from laser-tender (lib/tender/costing-copy.ts)", () => {
  it("fills what is empty here, keeps ours, flags a differing pair", () => {
    expect(costingPatch(row("A", { attachmentUrl: " - ", cvaValue: "" }), row("A", { attachmentUrl: "ENC1.x", cvaValue: "12", aluminiumPrice: 240 }))).toEqual({
      patch: { attachmentUrl: "ENC1.x", cvaValue: "12", aluminiumPrice: 240 }, differs: false,
    });
    expect(costingPatch(row("A", { attachmentUrl: "https://ours", aluminiumPrice: 0 }), row("A", { attachmentUrl: "https://theirs", aluminiumPrice: 0, priceBasis: "-" }))).toEqual({ patch: {}, differs: true });
    expect(costingPatch(row("A", { cvaValue: "12 " }), row("A", { cvaValue: "12" }))).toEqual({ patch: {}, differs: false });
  });

  const src = new PGlite(), dst = new PGlite();
  afterAll(() => Promise.all([src.close(), dst.close()]));
  const cols = `id, "updatedAt", "docketNumber", "attachmentUrl", "cvaValue", "proposedQty", "priceBasis", "aluminiumPrice", "allocatedTo"`;

  it("copies by docket number, in a dry run writes nothing, and a second run adds nothing", async () => {
    await src.exec(schemaSql());
    await dst.exec(schemaSql());
    await src.query(`INSERT INTO "SmartsheetTender" (${cols}) VALUES
      ('1', now(), 'ENQ-100', 'ENC1.office', '12.5', '10', 'FIRM', 240, 'THEIRS'),
      ('2', now(), 'ENQ-200', 'https://theirs', '9', NULL, NULL, NULL, NULL),
      ('3', now(), 'ENQ-300', '-', NULL, NULL, NULL, NULL, NULL),
      ('4', now(), 'ENQ-404', 'https://only-there', NULL, NULL, NULL, NULL, NULL)`);
    await dst.query(`INSERT INTO "SmartsheetTender" (${cols}) VALUES
      ('a', now(), 'ENQ-100', NULL, '-', NULL, NULL, NULL, 'OURS'),
      ('b', now(), 'ENQ-200', 'https://ours', NULL, NULL, 'VARIABLE', 255, NULL),
      ('c', now(), 'ENQ-300', NULL, NULL, NULL, NULL, NULL, NULL)`);
    const read = async () => (await dst.query(`SELECT ${cols.replace(`"updatedAt", `, "")} FROM "SmartsheetTender" ORDER BY id`)).rows;
    const before = await read();
    const counts = { source: 4, here: 3, matched: 3, notHere: 1, linksAdded: 1, parsedAdded: 2, differing: 1 };

    expect(await copyCosting(src as unknown as Db, dst as unknown as Db, true)).toEqual({ ...counts, dryRun: true });
    expect(await read()).toEqual(before);

    expect(await copyCosting(src as unknown as Db, dst as unknown as Db)).toEqual({ ...counts, dryRun: false });
    expect(await read()).toEqual([
      { id: "a", docketNumber: "ENQ-100", attachmentUrl: "ENC1.office", cvaValue: "12.5", proposedQty: "10", priceBasis: "FIRM", aluminiumPrice: 240, allocatedTo: "OURS" },
      { id: "b", docketNumber: "ENQ-200", attachmentUrl: "https://ours", cvaValue: "9", proposedQty: null, priceBasis: "VARIABLE", aluminiumPrice: 255, allocatedTo: null }, // ours kept
      { id: "c", docketNumber: "ENQ-300", attachmentUrl: null, cvaValue: null, proposedQty: null, priceBasis: null, aluminiumPrice: null, allocatedTo: null },
    ]);

    expect(await copyCosting(src as unknown as Db, dst as unknown as Db)).toMatchObject({ linksAdded: 0, parsedAdded: 0, differing: 1 });
  });
});

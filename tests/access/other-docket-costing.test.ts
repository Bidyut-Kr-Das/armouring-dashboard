// A docket lists only its own costing files (Puja, 18-Dec-26): a costing file naming another docket's number is left out.
import { PGlite } from "@electric-sql/pglite";
import { expect, it } from "vitest";
import { otherDocketCosting } from "../../lib/access/own-dockets.ts";

it("leaves out only a costing file that names another docket", async () => {
  const pg = new PGlite();
  const other = async (file: string, docket = "ENQ-22325-25-26") =>
    (await pg.query<{ x: boolean }>(`SELECT ${otherDocketCosting("$1::text", "$2::text")} AS x`, [file, docket])).rows[0].x;
  expect(await other("Costing_22345 - Touhid Sk.xlsx")).toBe(true);
  expect(await other("Costing_22325 - Touhid Sk.xlsx")).toBe(false);
  expect(await other("Costing_22325 rev 2 12.12.2026.xlsx")).toBe(false);
  expect(await other("Costing 2026.xlsx")).toBe(false);     // a year is not a docket number
  expect(await other("Spec 22345.pdf")).toBe(false);          // not a costing file
});

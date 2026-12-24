// A docket's two parts, cable (C) and conductor (CO): what a line's own words settle (user, 24-Dec-26).
import { expect, test, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import type { Db } from "../../lib/tender/sql.ts";
import type { MessagesClient } from "../../lib/tender/mail-extract.ts";
import { schemaSql } from "./_schema.ts";
import { fillItemParts, partFromWords, readParts, savePartField } from "../../lib/tender/part.ts";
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

async function setup() {
  const pg = new PGlite();
  await pg.exec(schemaSql());
  return pg as unknown as Db;
}
const ai = (parse: unknown) => ({ messages: { parse } }) as unknown as MessagesClient;
const lines = async (db: Db) => (await db.query(`SELECT party_item_name AS name, part, part_source AS source FROM enquiry_item ORDER BY id`)).rows;

test("the job gives each line its part: words first, the AI once per docket for the rest; a person's choice stands", async () => {
  const db = await setup();
  await db.query(`INSERT INTO enquiry (docket_no) VALUES ('ENQ-1')`);
  await db.query(`INSERT INTO enquiry_item (docket_no, party_item_name, propose_erp_item, part, part_source) VALUES
    ('ENQ-1', 'a', 'ACSR DOG CONDUCTOR', NULL, NULL), ('ENQ-1', 'b', '3 CORE X 300 SQ. MM. AL ARMD', NULL, NULL),
    ('ENQ-1', 'earth wire 7/3.15', NULL, NULL, NULL), ('ENQ-1', 'laying work', NULL, NULL, NULL), ('ENQ-1', 'c', 'ACSR DOG CONDUCTOR', 'C', 'someone@laser')`);
  const parse = vi.fn(async (req: { messages: { content: string }[] }) => {
    const said = req.messages[0].content.split("\n").map((l) => ({ id: l.split(":")[0], part: l.includes("earth wire") ? "CO" : null }));
    return { stop_reason: "end_turn", parsed_output: { lines: said } };
  });
  expect(await fillItemParts(db, { client: ai(parse) })).toEqual({ byWords: 2, byAi: 1, unsure: 1, waiting: 0 });
  expect(parse).toHaveBeenCalledTimes(1);
  expect((await lines(db)).map((l) => [l.name, l.part, String(l.source).split(":")[0]])).toEqual([["a", "CO", "words"], ["b", "C", "words"], ["earth wire 7/3.15", "CO", "ai"], ["laying work", null, "ai-unsure"], ["c", "C", "someone@laser"]]);
  // nothing changed: nothing written, the unsure line is not asked again
  expect(await fillItemParts(db, { client: ai(parse) })).toEqual({ byWords: 0, byAi: 0, unsure: 1, waiting: 0 });
  expect(parse).toHaveBeenCalledTimes(1);
});

test("a part's own status and person, on a docket of both kinds only; Allocated To is permanent once the part has its own", async () => {
  const db = await setup();
  await db.query(`INSERT INTO enquiry (docket_no) VALUES ('ENQ-1'), ('ENQ-2')`);
  await db.query(`INSERT INTO tender_assignee (name) VALUES ('PUJA'), ('RIYA')`);
  await db.query(`INSERT INTO enquiry_item (docket_no, party_item_name, part) VALUES ('ENQ-1', 'x', 'C'), ('ENQ-1', 'y', 'CO'), ('ENQ-1', 'z', 'CO'), ('ENQ-2', 'x', 'C')`);
  expect(await readParts(db, "ENQ-1")).toMatchObject({ split: true, undecided: 0, C: { lines: 1, status: null }, CO: { lines: 2, items: "y; z" } });
  expect((await savePartField(db, "me", "ENQ-2", "C", "status", "Quoted")).success).toBe(false);
  expect(await savePartField(db, "me", "ENQ-1", "CO", "status", "Quoted")).toEqual({ success: true });
  expect((await savePartField(db, "me", "ENQ-1", "CO", "allocatedTo", "NOBODY")).error).toBe("Invalid assignee");
  expect(await savePartField(db, "me", "ENQ-1", "CO", "allocatedTo", "PUJA")).toEqual({ success: true });
  expect((await savePartField(db, "me", "ENQ-1", "CO", "allocatedTo", "RIYA")).success).toBe(false);
  expect(await readParts(db, "ENQ-1")).toMatchObject({ C: { status: null, allocatedTo: null }, CO: { status: "Quoted", allocatedTo: "PUJA" } });
  // logged under its own table, so it never passes for an edit of the whole docket
  expect((await db.query(`SELECT table_name, pk, changes->>'part' AS part FROM audit_log ORDER BY id`)).rows).toEqual([{ table_name: "enquiry_part", pk: "ENQ-1", part: "CO" }, { table_name: "enquiry_part", pk: "ENQ-1", part: "CO" }]);
});

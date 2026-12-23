import { PGlite } from "@electric-sql/pglite";
import { expect, it } from "vitest";
import type { Prisma } from "../../lib/generated/prisma/client.ts";
import { clientColumns, TABLES } from "../../lib/tables/defs.ts";
import { defaultParams } from "../../lib/tables/params.ts";
import { fetchRows } from "../../lib/tables/query.ts";
import { refreshPartyContacts } from "../../lib/tender/party-contacts.ts";
import type { Db } from "../../lib/tender/sql.ts";
import { upsertSmartsheetTenders, type TenderRecord } from "../../lib/tender/sync/smartsheet.ts";
import { schemaSql } from "../tender/_schema.ts";

// A number or an email known for a party shows on all its enquiries (user, 18-Dec-26).
it("maps a party's numbers and emails across its enquiries", async () => {
  const pg = new PGlite();
  await pg.exec(schemaSql());
  const add = (d: string, party: string, day: string, no: string, mail: string) =>
    pg.query(`INSERT INTO enquiry (docket_no, party_name, enquiry_date, enquiry_contact_no, enquiry_from_email) VALUES ($1, $2, $3, $4, $5)`, [d, party, day, no, mail]);
  await add("ENQ-1", "GAYATRI AGENCY", "2026-12-17", "NA", "purchase1@gayatriagency.com");
  await add("ENQ-2", "Gayatri Agency Pvt. Ltd.", "2026-10-24", "7077721618", "QC@laserpowerinfra.com"); // the same party, written another way; our own address
  await add("ENQ-3", "GAYATRI AGENCY", "2026-06-06", "9883800025, 70777 21618", "pradyumna@gayatriagency.com");
  await add("ENQ-4", "OTHER PARTY", "2026-12-01", "NA", "x@other.com");
  await refreshPartyContacts({ query: (t, p) => pg.query(t, p as unknown[]) } as Db);
  const def = TABLES["tq-enquiries"], env = { client: { $queryRaw: async (q: Prisma.Sql) => (await pg.query(q.text, q.values)).rows } } as never;
  const rows = Object.fromEntries(((await fetchRows(def, defaultParams(def, "FLOW", ""), env)) as { rows: Record<string, unknown>[] }).rows.map((r) => [r.docketNumber, r]));
  expect(String(rows["ENQ-1"].contactNo).split("\n")).toEqual(["7077721618", "9883800025"]); // each number once, the newest enquiry's first
  expect(rows["ENQ-1"].contactNoOwn).toBe("NA"); // an edit still changes the docket's own value
  expect(String(rows["ENQ-3"].contactNo).split("\n")).toEqual(["7077721618", "9883800025"]); // "70777 21618" is the same number: once
  expect(String(rows["ENQ-1"].emailId).split("\n")).toEqual(["purchase1@gayatriagency.com", "pradyumna@gayatriagency.com"]);
  expect(String(rows["ENQ-2"].emailId).split("\n")).toEqual(["qc@laserpowerinfra.com", "purchase1@gayatriagency.com", "pradyumna@gayatriagency.com"]); // its own stays, but is not the party's
  expect(rows["ENQ-4"].contactNo).toBeNull();
  expect(String(rows["ENQ-4"].emailId).split("\n")).toEqual(["x@other.com"]);
}, 120_000);

// The number in Sales Enquiry 3 is the enquiry's own: highlighted in Contact numbers, and it comes in over an "NA" (user, 23-Dec-26).
it("takes a number added to Sales Enquiry 3 later over NA, keeps a number typed here, and names the column to highlight", async () => {
  const pg = new PGlite();
  await pg.exec(schemaSql());
  const db = { query: (t, p) => pg.query(t, p as unknown[]) } as Db;
  const sync = (docketNumber: string, contactNo: string) => upsertSmartsheetTenders(db, [{ docketNumber, contactNo, salesContactNo: contactNo } as TenderRecord]);
  for (const [d, no] of [["ENQ-1", "NA"], ["ENQ-1", "9000000001"], ["ENQ-2", "9000000002"], ["ENQ-2", "9000000003"]]) await sync(d, no);
  expect((await pg.query(`SELECT "contactNo" AS no, "salesContactNo" AS sales FROM "SmartsheetTender" ORDER BY "docketNumber"`)).rows).toEqual([{ no: "9000000001", sales: "9000000001" }, { no: "9000000002", sales: "9000000003" }]);
  // the sheet's line first with its person (else the saved name), then the others; a contact is dropped only when all its numbers are in that line
  await pg.exec(`INSERT INTO enquiry (docket_no, party_name, enquiry_date, enquiry_contact_no, enquiry_contact_person) VALUES ('ENQ-1', 'Alpha', '2026-12-04', '9000000001', 'Ramakant  Kushwaha,'), ('ENQ-2', 'Alpha', '2026-12-03', '9000000003', 'NA');
    INSERT INTO master_contact (whatsapp_no, party_company, contact_name, relation) VALUES ('919000000003', 'Alpha', 'DOM - Asha Rao - Alpha', 'LASER'), ('919000000004', 'Alpha', 'DOM - Asha Rao - Alpha', 'LASER')`);
  await refreshPartyContacts(db);
  const def = TABLES["tq-enquiries"], env = { client: { $queryRaw: async (q: Prisma.Sql) => (await pg.query(q.text, q.values)).rows } } as never;
  const rows = ((await fetchRows(def, defaultParams(def, "FLOW", ""), env)) as { rows: Record<string, unknown>[] }).rows;
  const asha = "Asha Rao: +919000000003, +919000000004";
  expect(rows.map((r) => [r.contactNoSheet, String(r.contactNo).split("\n")])).toEqual([
    ["Ramakant Kushwaha: 9000000001", ["Ramakant Kushwaha: 9000000001", asha, "9000000002"]],
    ["Asha Rao: 9000000003", ["Asha Rao: 9000000003", "9000000002", asha, "9000000001"]], // 9000000002 was typed in the app
  ]);
  const cols = clientColumns(TABLES["tq-enquiries"]);
  expect(cols.find((c) => c.key === cols.find((x) => x.key === "contactNo")?.markKey)).toMatchObject({ hidden: true, label: "Contact No in Sales Enquiry 3" });
  await pg.close();
}, 120_000);

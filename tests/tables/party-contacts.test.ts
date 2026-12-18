import { PGlite } from "@electric-sql/pglite";
import { expect, it } from "vitest";
import type { Prisma } from "../../lib/generated/prisma/client.ts";
import { TABLES } from "../../lib/tables/defs.ts";
import { defaultParams } from "../../lib/tables/params.ts";
import { fetchRows } from "../../lib/tables/query.ts";
import { refreshPartyContacts } from "../../lib/tender/party-contacts.ts";
import type { Db } from "../../lib/tender/sql.ts";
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

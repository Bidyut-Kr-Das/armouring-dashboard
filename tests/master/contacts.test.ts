// master_contact: the three tabs of the party contact sheet -> rows, the upsert and the page's table – on PGlite with the migration
// as written. Names and numbers are made up.
import fs from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Prisma } from "../../lib/generated/prisma/client.ts";
import { compareContacts, CONTACT_TABS, parseContacts, saveContacts } from "../../lib/master/contacts.ts";
import { canReadTable } from "../../lib/access/pages.ts";
import { CONTACT_TABLES } from "../../lib/tables/defs-contacts.ts";
import { TENDER_TABLES } from "../../lib/tables/defs-tender.ts";
import { defaultParams } from "../../lib/tables/params.ts";
import { fetchFacet, fetchRows } from "../../lib/tables/query.ts";
import { schemaSql } from "../tender/_schema.ts";
import { refreshPartyContacts } from "../../lib/tender/party-contacts.ts";

const HEAD = ["Party / Company", "Contact (as saved in WhatsApp)", "WhatsApp No.", "Contact Type", "Why in this group", "Laser Quotation Party", "Quotation Match"];
const row = (party: string, contact: string, no: string, match?: string) => [party, contact, no, "", "", "", ...(match === undefined ? [] : [match])];
const LASER = [HEAD, row("Party One", "DOM - A One - Party One", "+91 90000 00001", "Confirmed"), row("", "Abn someone", "+91 90000 00002")];
const GMD = [HEAD, row("Party Two", "GMD valve person", "+91 90000 00003", "Verify")];
const OTHER = [HEAD, row("Party Three", "INT-China - someone", "+8610000000004")];

describe("parseContacts", () => {
  it("takes the relation from the tab, the number as digits, and leaves a blank party empty", () => {
    expect(CONTACT_TABS.map((t) => t.relation)).toEqual(["LASER", "GMD", "OTHER"]);
    expect(parseContacts([LASER, GMD, OTHER])).toEqual({
      rows: [
        { whatsapp_no: "919000000001", party_company: "Party One", contact_name: "DOM - A One - Party One", relation: "LASER", match_status: "Confirmed" },
        { whatsapp_no: "919000000002", party_company: null, contact_name: "Abn someone", relation: "LASER", match_status: null },
        { whatsapp_no: "919000000003", party_company: "Party Two", contact_name: "GMD valve person", relation: "GMD", match_status: "Verify" },
        { whatsapp_no: "8610000000004", party_company: "Party Three", contact_name: "INT-China - someone", relation: "OTHER", match_status: null },
      ],
      skipped: [],
    });
  });
  it("finds the columns by header, wherever they are", () => {
    const moved = [["WhatsApp No.", "Quotation Match", "Contact (as saved in WhatsApp)", "Party / Company"], ["+91 90000 00009", "Likely", "Someone", "Party Nine"]];
    expect(parseContacts([moved, GMD, OTHER]).rows[0]).toEqual({ whatsapp_no: "919000000009", party_company: "Party Nine", contact_name: "Someone", relation: "LASER", match_status: "Likely" });
  });
  it("skips, with the place and the reason, what cannot be saved", () => {
    const bad = [HEAD, row("P", "No country code", "90000 00005"), row("P", "", "+91 90000 00006"), row("P", "Odd match", "+91 90000 00007", "Maybe"), row("P", "Again", "+91 90000 00001"), []];
    const { rows, skipped } = parseContacts([LASER, bad, OTHER]);
    expect(rows).toHaveLength(3);
    expect(skipped).toEqual([
      { tab: "GMD - Water", row: 2, reason: "no usable number with country code" },
      { tab: "GMD - Water", row: 3, reason: "no contact name" },
      { tab: "GMD - Water", row: 4, reason: 'unknown match status "Maybe"' },
      { tab: "GMD - Water", row: 5, reason: "number already in LASER row 2" },
    ]);
  });
  it("refuses the whole import when a tab is empty, broken or has lost a column", () => {
    expect(() => parseContacts([LASER, [HEAD], OTHER])).toThrow(/GMD - Water.*no rows/);
    expect(() => parseContacts([LASER, [["#REF!"]], OTHER])).toThrow(/GMD - Water.*missing/);
    expect(() => parseContacts([LASER, GMD])).toThrow(/OTHER PARTIES/);
  });
});

const MIGRATION = fs.readFileSync(new URL("../../prisma/migrations/20261216160000_master_contact/migration.sql", import.meta.url), "utf8");

describe("master_contact", () => {
  let pg: PGlite;
  beforeAll(async () => {
    pg = new PGlite();
    await pg.exec(MIGRATION);
  }, 60_000);
  beforeEach(() => pg.exec("DELETE FROM master_contact"));

  it("adds, then updates in place; a number gone from the sheet is kept and counted", async () => {
    const first = parseContacts([LASER, GMD, OTHER]).rows;
    expect(await compareContacts(pg, first)).toEqual({ added: 4, changed: 0, unchanged: 0, notInSheet: 0 });
    await saveContacts(pg, first);
    expect(await compareContacts(pg, first)).toEqual({ added: 0, changed: 0, unchanged: 4, notInSheet: 0 });

    const next = first.slice(1).map((r) => (r.whatsapp_no === "919000000003" ? { ...r, relation: "LASER" as const } : r));
    expect(await compareContacts(pg, next)).toEqual({ added: 0, changed: 1, unchanged: 2, notInSheet: 1 });
    await saveContacts(pg, next);
    const { rows } = await pg.query("SELECT whatsapp_no, relation FROM master_contact ORDER BY 1");
    expect(rows).toEqual([
      { whatsapp_no: "8610000000004", relation: "OTHER" },
      { whatsapp_no: "919000000001", relation: "LASER" },
      { whatsapp_no: "919000000002", relation: "LASER" },
      { whatsapp_no: "919000000003", relation: "LASER" },
    ]);
  });

  it("the page's table: only for readers of the page, by party with blanks last, found by part of a number", async () => {
    await saveContacts(pg, parseContacts([LASER, GMD, OTHER]).rows);
    const def = CONTACT_TABLES["master-contacts"];
    expect(def.roles).toEqual([]);
    expect(canReadTable({ role: "viewer", pages: { "/contacts": "read" } }, def.name)).toBe(true);
    expect(canReadTable({ role: "admin", pages: { "/enquiry": "write" } }, def.name)).toBe(false);
    const client = { $queryRaw: <T>(q: Prisma.Sql) => pg.query(q.text, q.values as unknown[]).then((r) => r.rows as T) };
    const env = { client, since: new Date(0) } as Parameters<typeof fetchRows>[2];
    const all = (await fetchRows(def, defaultParams(def, "CONTACTS", ""), env)).rows;
    expect(all.map((r) => r.party)).toEqual(["Party One", "Party Three", "Party Two", null]);
    expect(all[1]).toMatchObject({ contact: "INT-China - someone", whatsappNo: "+8610000000004", relation: "Others", match: null });
    const found = (await fetchRows(def, { ...defaultParams(def, "CONTACTS", ""), text: { whatsappNo: "0000003" } }, env)).rows;
    expect(found).toMatchObject([{ party: "Party Two", relation: "GMD", match: "Verify" }]);
  });
});

describe("Enquiries: contact numbers", () => {
  it("shows the enquiry's own number first, then the party's contacts as Name: numbers, one entry per person; no group, party name, Verify or nameless contact", async () => {
    const pg = new PGlite();
    await pg.exec(schemaSql());
    await pg.exec(`INSERT INTO enquiry (docket_no, party_name, enquiry_contact_no, enquiry_date, master) VALUES
        ('ENQ-1', 'ALPHA & SONS PVT. LTD.', '90000 00009 / 9000000002', '2026-12-04', 'smartsheet'), ('ENQ-2', 'Alpha & Sons Limited', 'NA', '2026-12-03', 'smartsheet'),
        ('ENQ-3', 'Beta Works', NULL, '2026-12-02', 'smartsheet'), ('ENQ-4', 'Pvt. Ltd.', NULL, '2026-12-01', 'smartsheet');
      INSERT INTO master_contact (whatsapp_no, party_company, contact_name, relation, match_status) VALUES
        ('919000000001', 'Alpha & Sons', 'DOM - Asha Rao ( Sr. Manager ) - Alpha & Sons', 'LASER', 'Confirmed'), ('919000000002', 'Alpha & Sons Ltd', 'DEPTT alpha BINA ji purchase', 'GMD', NULL),
        ('919000000007', 'Alpha & Sons', 'DOM - asha rao alpha', 'LASER', NULL), ('919000000008', 'Alpha & Sons', 'DOM - ALPHA & SONS PVT LTD-EPC Contractor-Manager-Purchase - AASPL', 'LASER', NULL),
        ('919000000010', 'Alpha & Sons', 'INT-South Africa - ALPHA AND SONS - Chetan Das', 'OTHER', NULL),
        ('919000000003', 'Alpha & Sons', 'C Three', 'LASER', 'Verify'), ('919000000004', 'Beta Works', 'D Four', 'LASER', 'Verify'),
        ('919000000005', NULL, 'E Five', 'OTHER', NULL), ('919000000006', 'Limited', 'F Six', 'OTHER', NULL);`);
    await refreshPartyContacts({ query: (t: string, p?: unknown[]) => pg.query(t, p) } as never); // the list reads party_contact (lib/tender/party-contacts.ts)
    const def = TENDER_TABLES["tq-enquiries"];
    const client = { $queryRaw: <T>(q: Prisma.Sql) => pg.query(q.text, q.values as unknown[]).then((r) => r.rows as T) };
    const env = { client, since: new Date(0) } as Parameters<typeof fetchRows>[2];
    const start = defaultParams(def, "FLOW", "");
    const people = ["Asha Rao: +919000000001, +919000000007", "Bina Ji: +919000000002", "Chetan Das: +919000000010"];
    const { rows, total } = await fetchRows(def, start, env);
    expect(total).toBe(4);
    expect(rows.map((r) => [r.docketNumber, r.contactNoOwn, r.contactNo])).toEqual([
      // a number typed on one enquiry of the party shows on its others too (user, 18-Dec-26)
      ["ENQ-1", "90000 00009 / 9000000002", [people[1], "90000 00009", people[0], people[2]].join("\n")], ["ENQ-2", "NA", [...people, "90000 00009"].join("\n")], ["ENQ-3", null, null], ["ENQ-4", null, null],
    ]);
    expect((await fetchRows(def, { ...start, text: { contactNo: "0000002" } }, env)).rows.map((r) => r.docketNumber)).toEqual(["ENQ-1", "ENQ-2"]);
    expect((await fetchFacet(def, "contactNo", start, "", 0, env)).options).toEqual([{ value: "", count: 2 }, { value: "90000 00009", count: 2 }, ...people.map((value) => ({ value, count: 2 }))]);
  }, 60_000);
});

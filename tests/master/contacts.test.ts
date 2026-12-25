// master_contact: the three tabs of the party contact sheet -> rows. Names and numbers are made up.

import { describe, expect, it } from "vitest";
import { CONTACT_TABS, parseContacts } from "../../lib/master/contacts.ts";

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

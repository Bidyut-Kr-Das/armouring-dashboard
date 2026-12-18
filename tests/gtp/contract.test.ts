// Contract GTP (Puja, 18-Dec-26): benefit proposals are kept only when their clause is on the page and their value comes from it; the
// contract gets a GTP record of its own; Accept / Reject changes the GTP and its client copy. PGlite with the migrations as written; the AI is a fake.
import { beforeAll, describe, expect, it } from "vitest";
import { applyDecisions, checkProposal, NOT_OFFERED, proposeBenefits, valueFromQuote } from "../../lib/gtp/auto/benefits.ts";
import type { GtpItem } from "../../lib/gtp/auto/draft.ts";
import { CONTRACT_GTP_TABLES } from "../../lib/tables/defs-contract-gtp.ts";
import { CONTRACT_RECORD_IDS, contractGtp, decide, requestContractGtp } from "../../lib/tender/contract-gtp.ts";
import type { Db } from "../../lib/tender/sql.ts";
import { schemaSql } from "../tender/_schema.ts";
import { freshDb } from "./_db.ts";

const tech = { email: "tech@example.com", role: "technical" };
const viewer = { email: "viewer@example.com", role: "viewer" };
const items: GtpItem[] = [{ title: "3.5C x 95 AL XLPE ARM", erpCode: "C1", flags: [], values: [
  { sl: "4", param: "ins_thickness", particulars: "Thickness of insulation", unit: "mm", value: "1.1", status: "OK" },
  { sl: "9", param: "drum_length", particulars: "Standard drum length", unit: "m", value: "1000", status: "OK" },
  { sl: "12", param: "type_test", particulars: "Type test", unit: "", value: "Fire survival test", status: "OK" },
] }];
const pages = { "TS.pdf": ["Clause 5.2 Insulation thickness: nominal 1.1 mm, minimum 0.89 mm at any point.", "Drum length shall be 1000 m ± 5 %. Fire survival test optional, if required by the purchaser."] };

describe("benefit proposals", () => {
  it("takes the new value from the quote, or the quote's number with its own tolerance", () => {
    expect(valueFromQuote("0.89 mm", "minimum 0.89 mm at any point", "Minimum or maximum allowed")).toBe(true);
    expect(valueFromQuote("950 m", "Drum length shall be 1000 m ± 5 %", "Drum length or tolerance")).toBe(true);
    expect(valueFromQuote("900 m", "Drum length shall be 1000 m ± 5 %", "Drum length or tolerance")).toBe(false);
    expect(valueFromQuote(NOT_OFFERED, "Fire survival test optional, if required", "Optional or if required")).toBe(true);
    expect(valueFromQuote(NOT_OFFERED, "Fire survival test shall be done", "Optional or if required")).toBe(false);
  });
  it("drops a proposal whose quote is not on its page, and keeps the row's own value as 'from'", () => {
    const base = { erpCode: "c1", param: "ins_thickness", sl: "4", to: "0.89 mm", kind: "Minimum or maximum allowed" as const, file: "TS.pdf", clause: "5.2", benefit: "less XLPE" };
    expect(checkProposal({ ...base, page: 1, quote: "minimum 0.89 mm at any point" }, pages, items)).toMatchObject({ from: "1.1", to: "0.89 mm", erpCode: "C1", particulars: "Thickness of insulation" });
    expect(checkProposal({ ...base, page: 2, quote: "minimum 0.89 mm at any point" }, pages, items)).toBeNull();
  });
  it("keeps only checked proposals from the AI's answer, one per row", async () => {
    const fake = (async () => ({ proposals: [
      { erp_code: "C1", param: "drum_length", sl: "9", to: "950", kind: "Drum length or tolerance", file: "TS.pdf", page: 2, clause: "", quote: "Drum length shall be 1000 m ± 5 %", benefit: "shorter drums" },
      { erp_code: "C1", param: "drum_length", sl: "9", to: "1050", kind: "Drum length or tolerance", file: "TS.pdf", page: 2, clause: "", quote: "Drum length shall be 1000 m ± 5 %", benefit: "fewer drums" },
      { erp_code: "C1", param: "type_test", sl: "12", to: NOT_OFFERED, kind: "Optional or if required", file: "TS.pdf", page: 2, clause: "", quote: "Fire survival test optional, if required by the purchaser", benefit: "no test cost" },
      { erp_code: "C1", param: "ins_thickness", sl: "4", to: "0.7", kind: "Minimum or maximum allowed", file: "TS.pdf", page: 1, clause: "", quote: "minimum 0.89 mm at any point", benefit: "made up" },
    ] })) as never;
    const r = await proposeBenefits({ items, pages }, { input: 0, output: 0 }, fake);
    expect(r.proposals.map((p) => [p.param, p.to])).toEqual([["drum_length", "950"], ["type_test", NOT_OFFERED]]);
    expect(r.notes[0]).toMatch(/2 suggestions were dropped/);
  });
  it("puts accepted changes in, rejected ones out, and waiting ones in or out by mode", () => {
    const p = [{ id: "a", erpCode: "C1", param: "drum_length", to: "950" }, { id: "b", erpCode: "C1", param: "type_test", to: NOT_OFFERED }] as never;
    const shown = applyDecisions(items, p, { a: { choice: "accept", by: "x", at: "" } }, "proposed")[0].values;
    expect(shown.map((v) => [v.value, v.changed, v.waiting])).toEqual([["1.1", false, false], ["950", true, false], [NOT_OFFERED, true, true]]);
    const sent = applyDecisions(items, p, { a: { choice: "reject", by: "x", at: "" } }, "original")[0].values;
    expect(sent.map((v) => v.value)).toEqual(["1.1", "1000", "Fire survival test"]);
  });
});

describe("contract GTP record and decisions", () => {
  let pg: Awaited<ReturnType<typeof freshDb>>["pg"], db: Db, recordId = "";
  beforeAll(async () => {
    ({ pg } = await freshDb(schemaSql()));
    db = { query: (text, params) => pg.query(text, params) };
    const snap = (n: number, data: object) => pg.query(`INSERT INTO sheet_snapshot (sheet_key, tab_name, row_no, data) VALUES ('SC_MC_IC', 'SC REPORT', $1, $2)`, [n, JSON.stringify(data)]);
    await snap(1, { "Contract Number": "KGP-1", "Quotation Number": "LQ-9", "Customer Name": "PARTY ONE", "Contract Date": "5-Dec-2026", "Item Code": "C1", "Item Name": "3.5C x 95 AL XLPE ARM", "Contract Qty": "10" });
    await snap(2, { "Contract Number": "KGP-1", "Quotation Number": "LQ-9", "Customer Name": "PARTY ONE", "Contract Date": "5-Dec-2026", "Item Code": "C1", "Item Name": "3.5C x 95 AL XLPE ARM", "Contract Qty": "2" });
    await pg.query(`INSERT INTO enquiry (docket_no, party_name, utility, quotation_no) VALUES ('ENQ-9', 'Party One', 'Utility A', 'lq-9')`);
    await pg.query(`INSERT INTO gtp_docket ("id", "docketNumber", "updatedAt", "createdAt") VALUES ('enq', 'ENQ-9', now(), now() - interval '1 day')`);
  }, 120_000);

  it("needs the GTP right, then makes a record of its own linked to the enquiry docket, one item per code", async () => {
    expect(await requestContractGtp(db, viewer, "KGP-1")).toMatchObject({ ok: false, status: 403 });
    const r = await requestContractGtp(db, tech, "kgp-1");
    if (!r.ok) throw new Error(r.error);
    recordId = r.job.recordId;
    expect(recordId).not.toBe("enq");
    expect(r.job.record).toMatchObject({ docketNumber: "ENQ-9", utility: "Utility A" });
    expect(r.job.record.items?.map((i) => i.erpCode)).toEqual(["C1"]);
    expect((await pg.query(`SELECT "loiNo" FROM gtp_docket WHERE "id" = $1`, [recordId])).rows[0]).toEqual({ loiNo: "KGP-1" });
    // the enquiry's own GTP never takes the contract's record
    expect((await pg.query(`SELECT "id" FROM gtp_docket WHERE "docketNumber" = 'ENQ-9' AND "id" NOT IN ${CONTRACT_RECORD_IDS}`)).rows).toEqual([{ id: "enq" }]);
  });

  it("lists the contract with its GTP and changes, and records each decision", async () => {
    const proposals = [{ id: "p1", erpCode: "C1", item: "3.5C", sl: "9", param: "drum_length", particulars: "Standard drum length", unit: "m", from: "1000", to: "950", kind: "Drum length or tolerance", clause: "", file: "TS.pdf", page: 2, quote: "q", benefit: "shorter drums" }];
    await pg.query(`UPDATE gtp_auto_run SET status = 'done', "result" = $2::jsonb WHERE "recordId" = $1`, [recordId, JSON.stringify({ items, proposals, notes: [] })]);
    const list = async (name: "tq-contract-gtp" | "tq-contract-gtp-changes", key?: string) => {
      const q = CONTRACT_GTP_TABLES[name].source({ machine: "FLOW", key } as never);
      return (await pg.query<Record<string, unknown>>(`SELECT * FROM ${q.text}`, q.values as unknown[])).rows;
    };
    expect(await list("tq-contract-gtp")).toMatchObject([{ contractNo: "KGP-1", contractDate: "2026-12-05", docket: "ENQ-9", items: 1, gtp: "Generated", waiting: 1, accepted: 0, gtpRecord: recordId }]);
    expect((await contractGtp(db, recordId, "original"))!.items[0].values[1].value).toBe("1000");
    expect(await decide(db, viewer, recordId, "p1", "accept")).toMatchObject({ ok: false, status: 403 });
    expect(await decide(db, tech, recordId, "nope", "accept")).toMatchObject({ ok: false, status: 404 });
    expect(await decide(db, tech, recordId, "p1", "accept")).toEqual({ ok: true });
    const g = (await contractGtp(db, recordId, "original"))!;
    expect([g.items[0].values[1].value, g.waiting]).toEqual(["950", 0]);
    expect(await list("tq-contract-gtp-changes", recordId)).toMatchObject([{ id: "p1", decision: "Accepted", fromValue: "1000", toValue: "950" }]);
    await decide(db, tech, recordId, "p1", null);
    expect((await list("tq-contract-gtp"))[0]).toMatchObject({ waiting: 1, accepted: 0 });
    expect((await pg.query(`SELECT count(*)::int AS n FROM audit_log WHERE table_name = 'contract_gtp'`)).rows[0]).toEqual({ n: 2 });
  });
});

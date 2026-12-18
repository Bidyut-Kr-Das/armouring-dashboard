import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { AWARD_SEED, TENDERS_KEY, type Award } from "../../lib/marketing/awards-seed.ts";
import { groupTenders, readTenderEnquiries, readWinner, tenderRow, toSearch, winnersStep, winnersStatus, type TenderEnquiry } from "../../lib/marketing/tender-winners.ts";
import type { Prisma } from "../../lib/generated/prisma/client.ts";
import { TABLES } from "../../lib/tables/defs.ts";
import { defaultParams } from "../../lib/tables/params.ts";
import { fetchRows } from "../../lib/tables/query.ts";
import type { Db } from "../../lib/tender/sql.ts";
import { schemaSql } from "../tender/_schema.ts";

const key = (s: string) => s.toLowerCase().replace(/\b(limited|ltd|pvt)\b|[^a-z0-9 ]/g, "").trim();
const enq = (docket: string, party: string, utility: string, day: string, lines: string[], o: Partial<TenderEnquiry> = {}): TenderEnquiry => ({ docket, party, partyKey: key(party), utility, utilityKey: key(utility), subject: "RFQ cables", tenderNo: null, day, quoted: true,
  contract: null, holder: "PUJA AGARWAL", person: "PRITIKANA", mail: "a@b.in", lines, later: null, ...o });
const award = (o: Partial<Award>): Award => ({ ...AWARD_SEED[0], id: "99", tender_no: null, ...o });

describe("who won our tenders (user, 17-Dec-26)", () => {
  it("puts the enquiries of one tender together by items and quantities, or by the tender number", () => {
    const g = groupTenders([
      enq("1", "Sterling Wilson", "South Bihar Power", "2025-12-01", ["A#22.857", "B#74", "C#5"]),
      enq("2", "Sugs Lloyd", "South Bihar Power", "2025-12-13", ["A#22.857", "B#74"]),
      enq("3", "Round Numbers", "South Bihar Power", "2025-12-13", ["C#5"]), // 5 km tells nothing
      enq("4", "Other Utility", "Kanpur Electricity", "2025-12-13", ["A#22.857"]),
      enq("5", "Too Late", "South Bihar Power", "2026-08-13", ["A#22.857", "B#74"]),
      enq("6", "By Number", "Kanpur Electricity", "2025-12-20", [], { tenderNo: "T-2398 / 2026_EB_7" }),
      enq("7", "By Number Too", "Kanpur Electricity", "2026-01-20", [], { tenderNo: "T2398-2026-EB-7" }),
    ]);
    expect(g.map((x) => x.map((r) => r.docket).join("+")).sort()).toEqual(["1+2", "3", "4", "5", "6+7"]);
  });

  it("names the winner from the surest source down, and the step", () => {
    const g = [enq("1", "Rajesh Power Services Ltd", "Dakshin Gujarat Vij (DGVCL)", "2026-09-01", []), enq("2", "Other EPC", "Dakshin Gujarat Vij (DGVCL)", "2026-09-05", [], { quoted: false })];
    expect(tenderRow(g, [], {})).toMatchObject({ result: "Not known yet", winner: null, step: null, partyCount: 2, quoted: "Rajesh Power Services Ltd", notQuoted: "Other EPC" });
    const likely = [g[0], { ...g[1], later: { docket: "P9", day: "2026-11-01" } }];
    expect(tenderRow(likely, [], {})).toMatchObject({ result: "Likely winner", winner: "Other EPC", step: "Ask the party if it got the work" });
    const s = { found: true, winner: "Third Party Infra", value_cr: 12, award_date: "2026-11-02", link: "https://x.in/a", note: "Same work", at: "2026-12-01T00:00:00Z", tries: 1 };
    expect(tenderRow(likely, [], { "2": s })).toMatchObject({ result: "Winner found", winner: "Third Party Infra", step: "Contact the winner: it did not ask us", link: "https://x.in/a" });
    expect(tenderRow(g, [], { "2": { ...s, winner: "Other EPC Pvt Ltd" } }).step).toBe("Quote to the winner: its enquiry is not quoted");
    expect(tenderRow(g, [award({})], { "2": s })).toMatchObject({ winner: "Rajesh Power Services", step: "Follow up our quotation with the winner" });
    expect(tenderRow(g, [award({ check: "Not relevant" })], {}).result).toBe("Not known yet");
    expect(tenderRow([{ ...g[0], contract: "S426Y-1" }, g[1]], [award({})], {})).toMatchObject({ result: "Order with us", winner: "Rajesh Power Services Ltd" });
  });

  it("takes a winner only with a source the search returned, and never the utility, us or an award of before", () => {
    const g = [enq("1", "X", "Kerala State Electricity Board", "2026-09-01", [])], seen = new Set(["https://ok.in/a"]);
    const say = (o: object) => readWinner(`Here: ${JSON.stringify({ found: true, winner: "Good EPC", link: "https://ok.in/a", value_cr: 5, award_date: "2026-10-01", note: "n", ...o })}`, seen, g, "2026-12-17");
    expect(say({})).toMatchObject({ found: true, winner: "Good EPC", value_cr: 5 });
    for (const bad of [{ link: "https://made-up.in" }, { winner: "Kerala State Electricity Board" }, { winner: "Laser Power & Infra Limited" }, { award_date: "2026-01-01" }, { winner: "" }, { found: false }]) expect(say(bad).found).toBe(false);
    expect(readWinner("sorry", seen, g, "2026-12-17").found).toBe(false);
  });

  it("says the JSON may stand after other text", () => {
    expect(readWinner('I looked at {three} pages.\n{"found": true, "winner": "Good EPC", "link": "https://ok.in/a"}', new Set(["https://ok.in/a"]), [enq("1", "X", "U", "2026-09-01", [])], "2026-12-17").winner).toBe("Good EPC");
  });

  it("searches what can be searched: old enough, quoted, several contractors first; again only after a while", () => {
    const one = [enq("1", "A", "U1", "2026-11-10", [])], two = [enq("2", "B", "U2", "2026-10-01", []), enq("3", "C", "U2", "2026-10-02", [])], young = [enq("4", "D", "U3", "2026-12-10", [])], open = [enq("5", "E", "Open Market", "2026-10-01", [])], none = [enq("6", "F", "U4", "2026-10-01", [], { quoted: false })];
    const gs = [one, two, young, open, none], pick = (s: object) => toSearch(gs, gs.map((g) => tenderRow(g, [], s as never)), s as never, "2026-12-17").map((g) => g[0].docket);
    expect(pick({})).toEqual(["2", "1"]);
    const no = { found: false, winner: null, value_cr: null, award_date: null, link: null, note: null, tries: 1 };
    expect(pick({ "3": { ...no, at: "2026-12-16T00:00:00Z" } })).toEqual(["1"]);
    expect(pick({ "3": { ...no, at: "2026-11-01T00:00:00Z" } })).toEqual(["1", "2"]);
    expect(pick({ "3": { ...no, at: "2026-11-01T00:00:00Z", tries: 3 } })).toEqual(["1"]);
  });
});

describe("in the database", () => {
  let pg: PGlite, db: Db;
  beforeAll(async () => {
    pg = new PGlite();
    await pg.exec(schemaSql());
    db = pg as unknown as Db;
    const e = async (d: string, party: string, utility: string, type: string, day: string, q: string | null = null) => {
      await pg.query(`INSERT INTO enquiry (docket_no, party_name, utility, enquiry_category, enquiry_date, quotation_no, email_subject) VALUES ($1, $2, $3, $4, $5, $6, 'RFQ')`, [d, party, utility, type, day, q]);
      await pg.query(`INSERT INTO "SmartsheetTender" (id, "updatedAt", "docketNumber") VALUES ($1, now(), $1)`, [d]);
    };
    await e("T1", "ALPHA LTD", "Kanpur Electricity", "Tender", "2026-10-01", "LQ-1");
    await e("T2", "BETA PVT LTD", "Kanpur Electricity", "Tender", "2026-10-05");
    await e("T3", "CESC LIMITED", "CESC Ltd", "Tender", "2026-10-05"); // the utility itself
    await e("T4", "GOVERNMENT-E-MARKETPLACE (GEM)", "X", "Tender", "2026-10-05");
    await e("P1", "BETA LIMITED", "Kanpur Electricity", "Purchase", "2026-11-05");
    await e("L1", "ALPHA LTD", "Kanpur Electricity", "Laser Tender", "2026-10-05");
    await pg.query(`INSERT INTO sheet_snapshot (sheet_key, tab_name, row_no, data) VALUES ('TENDER_DUMP', 'QTN DUMP', 1, $1)`, [JSON.stringify({ QUOTATION_NO: "lq-1", ITEM_CODE: "FA1", QUOTATION_QTY: "276.450" })]);
    await pg.query(`INSERT INTO enquiry_item (docket_no, propose_erp_item, qty) VALUES ('T2', 'CABLE @ FA1', 276.45), ('P1', 'CABLE @ fa1', 100)`);
  }, 60_000);

  it("reads the contractors' tenders with their items, groups them, searches and keeps the list the page shows", async () => {
    const rows = await readTenderEnquiries(db, "2026-12-17");
    expect(rows.map((r) => [r.docket, r.lines, r.later?.docket ?? null])).toEqual([["T1", ["FA1#276.45"], null], ["T2", ["FA1#276.45"], "P1"]]);
    const create = vi.fn(async () => ({ stop_reason: "end_turn", content: [{ type: "web_search_tool_result", content: [{ url: "https://news.in/kesco" }] }, { type: "text", text: '{"found": true, "winner": "Alpha Ltd", "value_cr": 40, "award_date": "2026-11-20", "link": "https://news.in/kesco", "note": "KESCo work"}' }] }));
    create.mockResolvedValueOnce({ stop_reason: "end_turn", content: [{ type: "text", text: '{"found": false, "note": "Search not yet performed"}' }] } as never); // told to search
    const client = { messages: { create } } as never;
    expect(await winnersStep(db, client, "2026-12-17")).toEqual({ ran: true, tenders: 1, searched: 1, found: 1, errors: [] });
    expect(await winnersStep(db, client, "2026-12-17")).toEqual({ ran: false });
    const def = TABLES["mkt-tender-winners"], env = { client: { $queryRaw: async (q: Prisma.Sql) => (await pg.query(q.text, q.values)).rows } } as never;
    const t = await fetchRows(def, defaultParams(def, "FLOW", ""), env);
    expect(t.rows[0]).toMatchObject({ winner: "Alpha Ltd", result: "Winner found", step: "Follow up our quotation with the winner", partyCount: 2, dockets: "T1, T2", valueCr: 40 });
    expect((await winnersStatus(db))?.text).toContain("1 of up to 24");
    // the day's searches are counted on, and a found winner is not searched again
    await pg.exec(`UPDATE sync_state SET last_success_at = now() - interval '1 hour' WHERE job = 'tender-winners'`);
    expect(await winnersStep(db, client, "2026-12-17")).toMatchObject({ ran: true, searched: 0 });
    expect((await winnersStatus(db))?.text).toContain("1 of up to 24");
    expect((await pg.query(`SELECT 1 FROM app_setting WHERE key = '${TENDERS_KEY}'`)).rows.length).toBe(1);
  });
});

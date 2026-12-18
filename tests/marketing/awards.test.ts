// Award watch (user, 17-Dec-26): matching with the enquiries, the form's save, pasted AI replies and the daily search.
import { describe, expect, it, vi } from "vitest";
import { addFound, awardStep, lastSearch, readAward, readReply, searchSegment, segmentsOf } from "../../lib/marketing/awards.ts";
import { SEGMENTS } from "../../lib/marketing/awards-seed.ts";
import { saveRegister } from "../../lib/marketing/qr-write.ts";
import { REGISTERS } from "../../lib/marketing/registers.ts";
import { MARKETING_TABLES as T } from "../../lib/tables/defs-marketing.ts";
import type { Db } from "../../lib/tender/sql.ts";
import { freshDb, ME, tableRows, tableStats } from "./_db.ts";

vi.setConfig({ testTimeout: 60_000 });
const DAY = "2026-12-17", key = { key: DAY };
const enq = (db: Db, docket: string, date: string, party: string, utility: string, quotation: string | null = null, o: { holder?: string; smartsheet?: string } = {}) =>
  db.query("INSERT INTO enquiry (docket_no, enquiry_date, party_name, utility, quotation_no, account_holder, smartsheet_docket_no) VALUES ($1, $2, $3, $4, $5, $6, $7)", [docket, date, party, utility, quotation, o.holder ?? null, o.smartsheet ?? null]);
const byName = async (db: Db) => Object.fromEntries((await tableRows(db, T["mkt-awards"], key)).map((r) => [String(r.contractor).split(" ")[0], r]));
const reply = (o: object = {}) => `Here it is:\n[${JSON.stringify({ contractor: "Nova Grid Projects Ltd", utility: "Tata Power Delhi (TPDDL)", project: "11 kV cabling", value_cr: 80, consultant: "MECON", last_date: "soon", award_date: "2026-12-10", link: "https://example.com/nova", ...o })}]`;

describe("award watch", () => {
  it("says for each award whether its enquiry came and was quoted", async () => {
    const db = await freshDb();
    await enq(db, "ENQ-21691", "2026-10-12", "SWASTIKA INFRA LIMITED", "MSEDCL", null, { holder: "ANIRUDDHA" });
    await enq(db, "ENQ-21691-A", "2026-10-12", "SWASTIKA INFRA LIMITED", "MSEDCL", null, { smartsheet: "ENQ-21691" }); // the same enquiry
    await enq(db, "ENQ-20637", "2026-07-20", "POLITE POWERTECH", "PGVCL", "LQ1");
    await enq(db, "ENQ-21101", "2026-08-22", "POLITE POWERTECH", "PGVCL");
    await enq(db, "ENQ-18370", "2026-01-10", "ADVAIT ENERGY", "DGVCL"); // too old for the November award
    await enq(db, "ENQ-22324", "2026-12-02", "VIVIANA POWER TECH", "DHBVN", "LQ2");
    await enq(db, "ENQ-22090", "2026-11-30", "CABCON INDIA LTD", "WBSEDCL");
    const a = await byName(db);
    expect(a.Cabcon).toMatchObject({ position: "Possible match", came: 0, dockets: "ENQ-22090" });
    expect(a.Swastika).toMatchObject({ position: "Came, not quoted", came: 1, notQuoted: "ENQ-21691", owner: "ANIRUDDHA" });
    expect(a.Polite).toMatchObject({ position: "Came, not quoted", came: 2, quoted: 1, notQuoted: "ENQ-21101" });
    expect(a.Viviana).toMatchObject({ position: "Quoted" });
    expect(a.Advait).toMatchObject({ position: "No enquiry yet", partyEnquiries: 1, lastEnquiry: "2026-01-10" });
    expect(a.Rajesh).toMatchObject({ position: "No enquiry yet", partyEnquiries: 0 });
    await db.query("INSERT INTO settings (key, value) VALUES ('marketing_rules', '{\"award_missed_days\": 30}')");
    expect((await byName(db)).Rajesh.position).toBe("Missed");
    expect(await tableStats(db, T["mkt-awards"], key)).toMatchObject({ Awards: 7, "Came, not quoted": 2, "To check": 0 });
    const months = await tableRows(db, T["mkt-awards-month"], key);
    expect(months.map((m) => m.group)).toEqual(["2026-11", "2026-10", "2026-09"]);
    expect(months[0]).toMatchObject({ awards: 4, reached: 1, cover: 25, quoted: 1, none: 3 });
    for (const t of ["mkt-awards-segment", "mkt-awards-utility", "mkt-awards-contractor"] as const) expect((await tableRows(db, T[t], key)).length).toBeGreaterThan(0);
  });
  it("saves through the shared form, with its audit row", async () => {
    const db = await freshDb();
    await saveRegister(db, REGISTERS.award, "1", { follow_up: "Contacted" }, ME, DAY);
    expect(await readAward(db, "1")).toMatchObject({ follow_up: "Contacted", contractor: "Rajesh Power Services" });
    const id = await saveRegister(db, REGISTERS.award, null, { contractor: "X", segment: SEGMENTS[4], award_date: "2026-12-01", check: "Confirmed" }, ME, DAY);
    expect(id).toBe("8");
    await expect(saveRegister(db, REGISTERS.award, null, { contractor: "X" }, ME, DAY)).rejects.toThrow(/needed/);
    expect((await db.query("SELECT action FROM audit_log WHERE table_name = 'market_awards' ORDER BY id")).rows.map((r) => r.action)).toEqual(["UPDATE", "INSERT"]);
  });
  it("takes an AI's reply once, whoever finds it, and leaves out what has no source or date", async () => {
    const db = await freshDb();
    expect(readReply(reply({ link: null }), SEGMENTS[0], "Qwen", DAY).left).toEqual(["Nova Grid Projects Ltd: no source link"]);
    expect(readReply(reply({ award_date: "2026-02-31" }), SEGMENTS[0], "Qwen", DAY).awards).toEqual([]);
    expect(() => readReply("nothing", SEGMENTS[0], "Qwen", DAY)).toThrow(/JSON/);
    const first = readReply(reply(), SEGMENTS[0], "Perplexity", DAY).awards;
    expect(first[0]).toMatchObject({ consultant: "MECON", last_date: null, check: "To check", party_words: "nova grid", utility_words: "Tata Power Delhi, TPDDL" });
    expect(await addFound(db, first, "Perplexity", ME)).toEqual({ added: 1, known: 0 });
    expect(await addFound(db, readReply(reply({ value_cr: 80.4, link: "https://other.com/a" }), SEGMENTS[0], "Gemini", DAY).awards, "Gemini", ME)).toEqual({ added: 0, known: 1 });
    expect(await readAward(db, "8")).toMatchObject({ found_by: "Perplexity, Gemini" });
    expect((await tableRows(db, T["mkt-awards-contractor"], key)).some((r) => String(r.group).startsWith("Nova"))).toBe(true);
    await saveRegister(db, REGISTERS.award, "8", { check: "Not relevant" }, ME, DAY);
    expect((await tableRows(db, T["mkt-awards-contractor"], key)).some((r) => String(r.group).startsWith("Nova"))).toBe(false);
  });
  it("searches once a day and keeps only links the search returned", async () => {
    const db = await freshDb();
    const answer = (link: string) => ({ stop_reason: "end_turn", content: [{ type: "web_search_tool_result", content: [{ type: "web_search_result", url: "https://example.com/nova" }] }, { type: "text", text: reply({ link }) }] });
    const client = (link: string) => ({ messages: { create: vi.fn(async () => answer(link)) } }) as never;
    expect((await searchSegment(client("https://made-up.com/x"), SEGMENTS[0], DAY)).awards).toEqual([]);
    expect((await searchSegment(client("https://example.com/nova"), SEGMENTS[0], "2027-02-01")).left).toEqual(["Nova Grid Projects Ltd: older than asked"]);
    expect(readReply(reply({ contractor: "M/s Rajesh Power Services Ltd." }), SEGMENTS[0], "Claude", DAY).awards[0].party_words).toBe("rajesh power");
    expect(await awardStep(db, client("https://example.com/nova"), DAY)).toMatchObject({ ran: true, added: 1, known: 9, errors: [] });
    expect(await awardStep(db, client("https://example.com/nova"), DAY)).toEqual({ ran: false });
    expect((await lastSearch(db))?.text).toMatch(/1 new, 9 already here/);
    expect(segmentsOf(DAY, true)).toHaveLength(10);
    expect(new Set(["2026-12-18", "2026-12-19", "2026-12-20"].flatMap((d) => segmentsOf(d))).size).toBe(10);
  });
});

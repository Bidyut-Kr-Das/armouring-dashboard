// GTP Manager and GTP Executive (Deepak, 22-Dec-26): the Manager asks the GTP type and every value without a source first, in one
// token; instructs the Executive (AUTO GTP) when there is no draft; checks the draft against its checklist. Made-up rows only.
import fs from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import type { GtpItem } from "../../lib/gtp/auto/draft.ts";
import type { GtpUser } from "../../lib/gtp/desk.ts";
import { addGtpCheckItem, applyAnswers, checkGtp, gtpManager, gtpManagerState, gtpQuestions } from "../../lib/gtp/manager.ts";
import type { Db } from "../../lib/tender/sql.ts";
import { freshDb } from "./_db.ts";

const MANAGER = fs.readFileSync(new URL("../../prisma/migrations/20261222250000_gtp_manager/migration.sql", import.meta.url), "utf8");
const tech: GtpUser = { email: "tech@example.com", role: "technical" };
const viewer: GtpUser = { email: "viewer@example.com", role: "viewer" };

const item = (over: Partial<GtpItem["values"][number]>[] = []): GtpItem => ({
  title: "3 CORE X 300 SQ. MM. AL/ARM - STRIP (XLPE) - 33 KV", erpCode: "FA1300099", flags: [],
  values: [
    { sl: "1", param: "manufacturer", particulars: "Name of manufacturer", unit: "", value: "Laser Power & Infra Limited", sourceType: "CONSTANT", status: "OK" },
    { sl: "2", param: "insThk", particulars: "Insulation thickness", unit: "mm", value: "8.8", sourceType: "TENDER", tenderValue: "8.8", status: "OK" },
    { sl: "3", param: "condScreen", particulars: "Conductor screen thickness", unit: "mm", value: "", status: "MISSING", flag: "spec and IS give no value" },
    { sl: "4", param: "qtyTol", particulars: "Overall quantity tolerance", unit: "", value: "-2%", sourceType: "TENDER", status: "OK" },
    ...over.map((o, i) => ({ sl: `9${i}`, param: `x${i}`, particulars: "Extra", unit: "", value: "", status: "OK" as const, ...o })),
  ],
});

describe("the Manager's questions and checklist", () => {
  it("asks the GTP type and every row without a source, together", () => {
    expect(gtpQuestions([item()], {}).map((q) => q.key)).toEqual(["type", "values.0:condScreen"]);
    expect(gtpQuestions([item()], { type: "Tender / Quotation", values: { "0:condScreen": "0.4" } })).toEqual([]);
    expect(gtpQuestions([item()], { type: "Tender / Quotation", blankOk: ["0:condScreen"] })).toEqual([]);
  });

  it("passes a clean tender GTP and catches the ENQ-21909 kind of mistakes", () => {
    const ok = checkGtp("Tender / Quotation", applyAnswers([item()], { values: { "0:condScreen": "0.4" } }, "tech@example.com"));
    expect(ok.filter((c) => !c.pass).map((c) => c.id)).toEqual([]);
    const bad = checkGtp("Tender / Quotation", [item([
      { param: "emboss", particulars: "Embossing on outer sheath", value: "LASER ELECTRIC, 33 kV, JBVNL", sourceType: "TENDER" },
      { param: "volt", particulars: "Permissible voltage variation", value: "±10%", sourceType: "LASER_PRACTICE" },
      { param: "tol", particulars: "Overall quantity tolerance", value: "-0.02", sourceType: "TENDER" },
      { param: "ins2", particulars: "Insulation", value: "9.0", sourceType: "TENDER", tenderValue: "8.8" },
      { param: "nosrc", particulars: "Fillers", value: "10" },
    ])]);
    expect(bad.filter((c) => !c.pass).map((c) => c.id).sort()).toEqual(["company", "percent", "source", "tenderExact", "tenderSources"]);
  });
});

describe("the harness: IS scope and economy (rules D1-D3)", () => {
  it("asks for a copy of every referred standard beyond the base cable IS (rule D4)", () => {
    const withAstm = item([{ param: "oi", particulars: "Oxygen index", value: "29", sourceType: "TENDER", tenderValue: "29", sourceRef: "Spec cl. 3.7, ASTM D2863" }]);
    expect(gtpQuestions([withAstm], { type: "Approval", blankOk: ["0:condScreen"] }).map((q) => q.key)).toEqual(["standards.ASTM D2863"]);
    expect(gtpQuestions([withAstm], { type: "Approval", blankOk: ["0:condScreen"], standards: ["ASTM D2863"] })).toEqual([]);
  });

  it("fails an IS the party does not name and a habit value on a price-bearing row", () => {
    const base = item([{ param: "spec", particulars: "Applicable standard", value: "IS 7098 (Part 2)", sourceType: "TENDER", sourceRef: "Spec cl. 2.1, IS 7098, IS 9968 and ASTM D2863" }]);
    const ok = checkGtp("Tender / Quotation", applyAnswers([item([
      { param: "inner", particulars: "Inner sheath thickness", value: "0.7", sourceType: "IS", sourceRef: "IS 7098-2 Table 5" },
      { param: "x", particulars: "Something", value: "1", sourceType: "IS", sourceRef: "IS 9968 cl. 4" },
      { param: "oi", particulars: "Oxygen index", value: "29", sourceType: "IS", sourceRef: "ASTM D2863" },
    ]), base], { values: { "0:condScreen": "0.4", "1:condScreen": "0.4" } }, "t@example.com"));
    expect(ok.filter((c) => !c.pass).map((c) => c.id)).toEqual([]);
    const bad = checkGtp("Approval", [item([
      { param: "arm", particulars: "Nos. of armour strips", value: "68", sourceType: "LASER_PRACTICE" },
      { param: "y", particulars: "Something", value: "2", sourceType: "IS", sourceRef: "IS 12345" },
      { param: "z", particulars: "Something else", value: "3", sourceType: "IS", sourceRef: "as per standard" },
      { param: "w", particulars: "Smoke", value: "60", sourceType: "IS", sourceRef: "ASTM E662" },
    ])]);
    const failed = bad.filter((c) => !c.pass);
    expect(failed.map((c) => c.id)).toEqual(expect.arrayContaining(["economy", "isScope"]));
    expect(failed.find((c) => c.id === "isScope")!.note).toMatch(/row 9[123]; .*row 9[123]; .*row 9[123]/);
  });
});

describe("the Manager on a GTP record", () => {
  let pg: Awaited<ReturnType<typeof freshDb>>["pg"];
  let db: Db;
  beforeAll(async () => {
    ({ pg } = await freshDb(MANAGER));
    db = { query: (text, params) => pg.query(text, params) };
    await pg.exec(`INSERT INTO gtp_docket ("id", "docketNumber", "utility", "updatedAt") VALUES ('d1', 'ENQ-00001-25-26', 'Utility A', now());`);
  }, 120_000);

  it("instructs the Executive when there is no draft, then asks, then checks", async () => {
    expect(await gtpManager(db, viewer, "d1", {})).toMatchObject({ ok: false, status: 403 });
    const first = await gtpManager(db, tech, "d1", {});
    expect(first).toMatchObject({ ok: true, stage: "EXECUTIVE" });
    expect((await pg.query<{ n: number }>(`SELECT count(*)::int AS n FROM gtp_auto_run`)).rows[0].n).toBe(1);
    await pg.query(`UPDATE gtp_auto_run SET "status" = 'done', "result" = $1::jsonb`, [JSON.stringify({ items: [item()] })]);
    const asked = await gtpManager(db, tech, "d1", {});
    expect(asked).toMatchObject({ ok: true, stage: "TOKEN" });
    const done = await gtpManager(db, tech, "d1", { type: "Tender / Quotation", values: { "0:condScreen": "0.4" } });
    expect(done).toMatchObject({ ok: true, stage: "RELEASED" });
    expect(done.ok && "checks" in done && done.checks!.filter((c) => c.pass === null).length).toBe(4);   // the 4 ENQ-21909 points
    expect(await addGtpCheckItem(db, tech, "Drum length as the spec", done.ok && "token" in done ? done.token.id : null)).toMatchObject({ ok: true });
    expect((await gtpManagerState(db, "d1")).learned).toHaveLength(5);
  });
});

// Phase P2 (guide sections 1.5, 5 and 8): the DP rules live in dist_rule as the guide words them; only a rule the MD
// approved, with its days given, raises flags; the flags follow the data. On PGlite against the migrations as written.
import { beforeEach, describe, expect, it } from "vitest";
import { changeRule, flagAct, ruleState, rulesInForce, runFlags, type RulePatch } from "../../lib/dist/rules.ts";
import { importExtract, setOwner } from "../../lib/dist/store.ts";
import { DIST_TABLES } from "../../lib/tables/defs-dist.ts";
import { defaultParams } from "../../lib/tables/params.ts";
import { fetchRows } from "../../lib/tables/query.ts";
import { EXTRACT, freshDb } from "./_db.ts";

let db: Awaited<ReturnType<typeof freshDb>>;
beforeEach(async () => {
  db = await freshDb();
  await db.pg.exec(`INSERT INTO users (id, email, name) VALUES ('u1', 'owner@example.com', 'Owner One')`);
  await importExtract(db, EXTRACT);
}, 60_000);

const rows = async (name: keyof typeof DIST_TABLES, key = "") => (await fetchRows(DIST_TABLES[name], { ...defaultParams(DIST_TABLES[name], "DIST", key), size: 100 }, db.env)).rows;
const rule = async (code: string) => (await rulesInForce(db)).find((r) => r.code === code)!;
/** The MD's change to a rule: what is not given stays as it is. */
const change = async (code: string, patch: Partial<RulePatch>) => {
  const r = await rule(code);
  return changeRule(db, { code, who: "md@example.com", patch: { status: r.status, days: r.condition.days == null ? "" : String(r.condition.days), rule: r.rule, onFail: r.onFail, ...patch } });
};
const approve = async (...codes: string[]) => {
  for (const c of codes) expect(await change(c, { status: "approved" }), c).toBeNull();
};
const flags = async (key = "open") => (await rows("dist-flags", key)).map((f) => `${f.rule} ${f.ref}`).sort();
const NO_DAYS = ["DP-A-01", "DP-A-05", "DP-B-01", "DP-B-02", "DP-C-01", "DP-D-02", "DP-D-03"];

describe("the rules table", () => {
  it("holds the guide's 17 rules, all proposed, with no number where the guide says to confirm", async () => {
    const all = await rulesInForce(db);
    expect(all.map((r) => r.code)).toEqual(["DP-A-01", "DP-A-02", "DP-A-03", "DP-A-04", "DP-A-05", "DP-A-06", "DP-A-07", "DP-B-01", "DP-B-02", "DP-C-01", "DP-C-02", "DP-D-01", "DP-D-02", "DP-D-03", "DP-D-04", "DP-D-05", "DP-E-01"]);
    expect(new Set(all.map((r) => r.status))).toEqual(new Set(["proposed"]));
    expect(all.filter((r) => "days" in r.condition).map((r) => [r.code, r.condition.days])).toEqual([["DP-A-02", null], ["DP-A-03", null], ["DP-A-04", null], ["DP-D-05", null]]);
    expect((await rule("DP-A-04")).rule).toBe("Bill older than to confirm (proposed 365) days");
  });
  it("says for each rule whether it is running, the same in the table as in the code", async () => {
    await approve("DP-A-01", "DP-A-04", "DP-C-02");
    const shown = Object.fromEntries((await rows("dist-rules")).map((r) => [r.code, r.running]));
    for (const r of await rulesInForce(db)) expect(shown[r.code], r.code).toBe(ruleState(r));
    expect(shown).toMatchObject({ "DP-A-01": "Running", "DP-A-02": "Waiting for the MD's approval", "DP-A-04": "Days to confirm", "DP-A-06": "Enforced when a stage is moved", "DP-E-01": "Enforced when a figure is shown" });
    expect(shown["DP-C-02"]).toMatch(/^Cannot run yet: needs the PV rule/); // approved or not
    expect((await rows("dist-rules")).find((r) => r.code === "DP-A-04")).toMatchObject({ days: "To confirm (proposed 365)", status: "Approved" });
  });
  it("a change is a new version: the old one is kept as replaced and each changed value is logged", async () => {
    expect(await change("DP-A-04", { status: "approved", days: "365" })).toBeNull();
    expect(await change("DP-A-04", {})).toBe("Nothing was changed.");
    expect(await change("DP-A-04", { days: "0" })).toMatch(/whole number/);
    expect(await change("DP-A-01", { days: "5" })).toBe("This rule has no threshold in days.");
    expect(await change("DP-A-01", { status: "done" })).toMatch(/status/);
    expect(await changeRule(db, { code: "DP-X-99", who: "md@example.com", patch: { status: "approved", days: "", rule: "x", onFail: "x" } })).toBe("No such rule.");
    const versions = (await db.pg.query<{ status: string; days: string | null; replaced: boolean }>(`SELECT status, condition ->> 'days' AS days, replaced_by IS NOT NULL AS replaced FROM dist_rule WHERE code = 'DP-A-04' ORDER BY id`)).rows;
    expect(versions).toEqual([{ status: "replaced", days: null, replaced: true }, { status: "approved", days: "365", replaced: false }]);
    expect((await rows("dist-changes", "dist_rule")).map((c) => [c.by, c.key, c.field, c.oldValue, c.newValue]).sort()).toEqual([
      ["md@example.com", "DP-A-04", "days", "to confirm", "365"],
      ["md@example.com", "DP-A-04", "status", "proposed", "approved"],
    ]);
    expect((await rows("dist-rules", "replaced")).map((r) => [r.code, r.status])).toEqual([["DP-A-04", "Replaced"]]);
  });
});

describe("contractor payment control (phase P3)", () => {
  const c1 = async () => (await rows("dist-contractors")).find((r) => r.contractor === "Contractor One")!;
  it("a contractor billed above ERP consumption reads Ask the MD until the MD waives the flag; a payment after the flag shows", async () => {
    expect((await rows("dist-contractors")).map((r) => [r.contractor, r.payCheck])).toEqual([["Contractor Two", "No gap"], ["Contractor One", "Billed above ERP consumption – not flagged yet"]]);
    await approve("DP-B-01");
    await runFlags(db);
    expect(await c1()).toMatchObject({ payCheck: "Ask the MD before paying (DP-B-01)", approvedBy: null, paidAfterFlag: null }); // CP1 was paid on 02-Oct-26, before the flag
    await db.pg.exec(`INSERT INTO dist_contractor_payment (id, contractor_id, project_id, date, amount) VALUES ('CP9', 'C1', 'P1', (now() AT TIME ZONE 'Asia/Kolkata')::date + 1, 500000)`);
    expect(await c1()).toMatchObject({ payCheck: "Ask the MD before paying (DP-B-01)", paidAfterFlag: 5 }); // Rs 5 lakh released past the flag without the MD
    const [{ id }] = (await rows("dist-flags", "open")) as { id: number }[];
    await flagAct(db, { id, act: "waive", text: "Measured at site", who: "md@example.com" });
    expect(await c1()).toMatchObject({ payCheck: "MD approved", approvedBy: "md@example.com", paidAfterFlag: null });
    // The MD's yes lasts while the gap does: bills back within consumption close the waiver, and a new gap asks the MD again.
    await db.pg.exec(`UPDATE dist_contractor_bill SET qty = 3312 WHERE id = 'CB1'`);
    expect(await runFlags(db)).toMatchObject({ failing: 0, closed: 1 });
    expect((await c1()).payCheck).toBe("No gap");
    expect(await rows("dist-flags", "closed")).toMatchObject([{ status: "Done", closedBy: "rule check (was waived by md@example.com)" }]);
    expect((await rows("dist-changes", "dist_flag")).map((c) => [c.by, c.oldValue, c.newValue])).toEqual([["rule check", "waived", "done"], ["md@example.com", "open", "waived: Measured at site"]]);
    await db.pg.exec(`UPDATE dist_contractor_bill SET qty = 4000 WHERE id = 'CB1'`);
    expect(await runFlags(db)).toMatchObject({ raised: 1 });
    expect(await c1()).toMatchObject({ payCheck: "Ask the MD before paying (DP-B-01)", approvedBy: null });
  });
});

describe("flags", () => {
  it("nothing is flagged until the MD approves a rule", async () => {
    expect(await runFlags(db)).toEqual({ rules: 0, failing: 0, raised: 0, closed: 0 });
    expect(await flags()).toEqual([]);
  });
  it("approved rules flag what fails, once: to the bill's owner or the project's HOD, locations as one flag per project", async () => {
    await approve(...NO_DAYS);
    expect(await runFlags(db)).toEqual({ rules: 7, failing: 9, raised: 9, closed: 0 });
    expect(await flags()).toEqual(["DP-A-01 B-1", "DP-A-01 B-3", "DP-A-05 B-1", "DP-A-05 B-3", "DP-B-01 C1|P1", "DP-B-02 C2|P1", "DP-C-01 T1", "DP-D-02 P1", "DP-D-03 P1"]);
    expect(await runFlags(db)).toEqual({ rules: 7, failing: 9, raised: 0, closed: 0 });
    const all = await rows("dist-flags", "open");
    const of = (r: string, ref: string) => all.find((f) => f.rule === r && f.ref === ref)!;
    expect(of("DP-B-01", "C1|P1")).toMatchObject({ message: "Contractor One: 1 item(s) billed above ERP consumption", project: "Project One", goesTo: "flag + hold payment (to confirm); ask MD", status: "Open", age: 0 });
    expect(of("DP-B-02", "C2|P1").message).toBe("Contractor Two: paid above the bills received; his fund requirement shows 0");
    expect(of("DP-C-01", "T1").message).toBe("Interim retention of bill B-1: claimable from 2026-01-01, not claimed");
    expect(of("DP-D-02", "P1").message).toBe("1 location(s) with JMR done but survey not done");
    expect(of("DP-D-03", "P1").message).toBe("2 location(s) without HOD / supervisor");
  });
  it("a flag closes when the thing is put right, and follows the bill's owner", async () => {
    await approve("DP-A-01", "DP-A-05");
    await runFlags(db);
    await setOwner(db, { billNo: "B-1", ownerUserId: "u1", who: "md@example.com" });
    expect(await runFlags(db)).toEqual({ rules: 2, failing: 3, raised: 0, closed: 1 });
    expect(await flags()).toEqual(["DP-A-01 B-3", "DP-A-05 B-1", "DP-A-05 B-3"]);
    expect(await flags("u1")).toEqual(["DP-A-05 B-1"]);
    expect((await rows("dist-flags", "closed")).map((f) => [f.rule, f.ref, f.status, f.closedBy])).toEqual([["DP-A-01", "B-1", "Done", "rule check"]]);
    expect(await change("DP-A-05", { status: "off" })).toBeNull(); // a rule switched off: its flags close
    expect(await runFlags(db)).toMatchObject({ rules: 1, closed: 2 });
  });
  it("threshold rules run only with the MD's days: older than 365 days flags the 2023 bill, to the MD's list (no owner)", async () => {
    await approve("DP-A-02", "DP-A-03", "DP-A-04", "DP-D-05");
    expect(await runFlags(db)).toEqual({ rules: 0, failing: 0, raised: 0, closed: 0 });
    await change("DP-A-04", { days: "365" });
    await runFlags(db);
    expect(await flags()).toEqual(["DP-A-04 B-1"]); // B-3 is of 15-Sep-26
    expect((await rows("dist-flags", "open"))[0]).toMatchObject({ message: "Bill older than 365 days: bill of 2023-04-03", owner: null, goesTo: "flag to MD list" });
    await change("DP-A-02", { days: "7" });
    await change("DP-D-05", { days: "3" });
    await runFlags(db);
    expect(await flags()).toEqual(["DP-A-02 B-1", "DP-A-02 B-3", "DP-A-04 B-1", "DP-D-05 P1"]);
    // DP-A-03: a started bill whose stage has not moved since; a bill not started is DP-A-02's
    await change("DP-A-03", { days: "30" });
    await db.pg.exec(`UPDATE dist_bill SET followup_stage = 'Submitted to client' WHERE bill_no = 'B-1'`);
    await runFlags(db);
    expect(await flags()).toEqual(["DP-A-02 B-3", "DP-A-03 B-1", "DP-A-04 B-1", "DP-D-05 P1"]);
    await db.pg.exec(`INSERT INTO dist_followup_log (bill_no, by_user_id, mode, note, stage_from, stage_to) VALUES ('B-1', 'u1', 'call', 'x', 'Followup Yet To Do', 'Submitted to client')`);
    await runFlags(db);
    expect(await flags()).toEqual(["DP-A-02 B-3", "DP-A-04 B-1", "DP-D-05 P1"]);
  });
  it("DP-D-05 with 3 days: nothing consumed for 3 whole days is not yet a flag, for 4 it is", async () => {
    await change("DP-D-05", { status: "approved", days: "3" });
    const last = (ago: number) => db.pg.exec(`UPDATE dist_consumption SET date = (now() AT TIME ZONE 'Asia/Kolkata')::date - ${ago}`);
    await last(3);
    await runFlags(db);
    expect(await flags()).toEqual([]);
    await last(4);
    await runFlags(db);
    expect(await flags()).toEqual(["DP-D-05 P1"]);
  });
  it("the MD waives a flag with a reason and can take it back; a waived flag is not raised again; audit remarks; all logged", async () => {
    await approve("DP-B-01");
    await runFlags(db);
    const [{ id }] = (await rows("dist-flags", "open")) as { id: number }[];
    expect(await flagAct(db, { id, act: "waive", text: " ", who: "md@example.com" })).toBe("Write why the flag is waived.");
    expect(await flagAct(db, { id, act: "remark", text: "Checked the PG clamp issue slips", who: "audit@example.com" })).toBeNull();
    expect(await flagAct(db, { id, act: "waive", text: "Measured at site", who: "md@example.com" })).toBeNull();
    expect(await flagAct(db, { id, act: "waive", text: "again", who: "md@example.com" })).toBe("No open flag with this number.");
    expect(await runFlags(db)).toEqual({ rules: 1, failing: 1, raised: 0, closed: 0 });
    expect(await rows("dist-flags", "closed")).toMatchObject([{ id, status: "Waived by the MD", closedBy: "md@example.com", auditRemark: "Checked the PG clamp issue slips" }]);
    expect(await flagAct(db, { id, act: "reopen", text: "", who: "md@example.com" })).toBeNull();
    expect(await flagAct(db, { id: 999, act: "remark", text: "x", who: "audit@example.com" })).toBe("No such flag.");
    expect(await flags()).toEqual(["DP-B-01 C1|P1"]);
    expect((await rows("dist-changes", "dist_flag")).map((c) => [c.by, c.field, c.oldValue, c.newValue])).toEqual([
      ["md@example.com", "status", "waived", "open"],
      ["md@example.com", "status", "open", "waived: Measured at site"],
      ["audit@example.com", "audit_remark", null, "Checked the PG clamp issue slips"],
    ]);
  });
});

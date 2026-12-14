// The import (guide ground rule 3: ERP is master; the module adds only follow-up, ownership, logs and flags): source
// columns only, so a re-import never loses the follow-up, and a bill missing from a later extract is kept.
import { beforeEach, describe, expect, it } from "vitest";
import { Prisma } from "../../lib/generated/prisma/client.ts";
import { normalise, SOURCE_TABLES, SPECS } from "../../lib/dist/import.ts";
import { freshness, importExtract } from "../../lib/dist/store.ts";
import { distTotals, retentionReceivable, unallocated } from "../../lib/dist/data.ts";
import { EXTRACT, freshDb } from "./_db.ts";

let db: Awaited<ReturnType<typeof freshDb>>;
beforeEach(async () => {
  db = await freshDb();
}, 60_000);
const one = async <T>(q: Prisma.Sql) => (await db.$queryRaw<T[]>(q))[0];

describe("reading an extract", () => {
  const bill = SPECS.find((s) => s.table === "dist_bill")!;
  it("leaves out, and lists, a row it cannot read: unknown type, missing balance, typed number, twice", () => {
    const base = { billNo: "X", projectId: "P1", billDate: "2026-10-30", type: "RA", amount: 100, allocated: 0, balance: 100 };
    const { rows, skipped } = normalise(bill, [base, { ...base, billNo: "Y", type: "Advance" }, { ...base, billNo: "Z", balance: null }, { ...base, billNo: "W", amount: "1,00,000" }, base]);
    expect(rows).toEqual([{ bill_no: "X", project_id: "P1", bill_date: "2026-10-30", party_bill_no: null, type: "RA", amount: 100, allocated: 0, balance: 100 }]);
    expect(skipped).toEqual(['Y: type "Advance" is not one of Supply, Erection, RA, PV, Final', "Z: balance missing", 'W: amount "1,00,000" not readable', "X: twice in the extract – first kept"]);
  });
  it("covers the guide's source tables and none of the website's own", () => {
    expect(SOURCE_TABLES).toHaveLength(16);
    for (const t of ["dist_followup_log", "dist_flag", "dist_rule", "dist_change", "dist_sync_run"]) expect(SOURCE_TABLES).not.toContain(t);
    const cols = SPECS.flatMap((s) => s.cols.map((c) => `${s.table}.${c.col}`));
    for (const app of ["dist_bill.followup_stage", "dist_bill.owner_user_id", "dist_bill.next_action_date", "dist_bill.last_contact_at", "dist_project.hod_user_id", "dist_location.supervisor_user_id", "dist_contractor_payment.on_hold", "dist_contractor_payment.hold_reason"])
      expect(cols).not.toContain(app);
  });
});

describe("storing an extract", () => {
  it("stores every table, logs each run, and the totals are plain sums", async () => {
    const res = await importExtract(db, EXTRACT);
    expect(res.map((r) => r.table)).toEqual(SOURCE_TABLES);
    expect(res.every((r) => r.ok && r.note === null)).toBe(true);
    expect((await freshness(db, ["dist_bill", "dist_rule"])).map((f) => !!f.at)).toEqual([true, false]);
    const t = await distTotals(db);
    expect(t).toMatchObject({ loa: 70_00_00_000, billed: 17_00_00_000, billWiseOs: 8_00_00_000, billedOpen: 12_00_00_000, allocatedOpen: 4_00_00_000, openBills: 2, yetToDo: 2, noOwner: 2, cn: 10_00_000, pvDn: 20_00_000, jvP: 30_00_000, jvNp: 5_00_000, paidContractors: 4_68_50_000, received: 10_50_00_000 });
    expect(retentionReceivable(t)).toBe(75_00_000); // the released one is not receivable
    expect(unallocated(t)).toBe(1_50_00_000);
  });

  it("a re-import keeps owner, stage, next date and the log; updates the source figures; keeps a bill the extract no longer gives", async () => {
    await importExtract(db, EXTRACT);
    await db.$executeRaw(Prisma.sql`UPDATE dist_bill SET owner_user_id = 'u1', followup_stage = 'Verified L1', next_action_date = '2026-12-20', last_contact_at = now() WHERE bill_no = 'B-1'`);
    await db.$executeRaw(Prisma.sql`INSERT INTO dist_followup_log (bill_no, by_user_id, mode, note, stage_from, stage_to) VALUES ('B-1', 'u1', 'call', 'spoke to the AE', 'Submitted to client', 'Verified L1')`);
    await db.$executeRaw(Prisma.sql`UPDATE dist_project SET hod_user_id = 'u2' WHERE id = 'P1'`);
    const t = EXTRACT.tables;
    const res = await importExtract(db, {
      source: "test",
      tables: { dist_project: t.dist_project, dist_bill: [{ ...t.dist_bill[0], allocated: 7_00_00_000, balance: 3_00_00_000 }, { ...t.dist_bill[1], billNo: "B-9", projectId: "NOPE" }], dist_receipt: [t.dist_receipt[0]] },
    });
    expect(res.map((r) => [r.table, r.ok, r.rows])).toEqual([["dist_project", true, 2], ["dist_bill", true, 1], ["dist_receipt", true, 1]]);
    expect(res[1].note).toBe("1 left out: B-9: project NOPE is not in dist_project");
    expect(await one(Prisma.sql`SELECT owner_user_id, followup_stage, to_char(next_action_date, 'YYYY-MM-DD') AS next, balance::float8 AS balance, last_contact_at IS NOT NULL AS contacted FROM dist_bill WHERE bill_no = 'B-1'`))
      .toEqual({ owner_user_id: "u1", followup_stage: "Verified L1", next: "2026-12-20", balance: 3_00_00_000, contacted: true });
    expect(await one(Prisma.sql`SELECT count(*)::int AS n FROM dist_followup_log`)).toEqual({ n: 1 });
    expect(await one(Prisma.sql`SELECT hod_user_id FROM dist_project WHERE id = 'P1'`)).toEqual({ hod_user_id: "u2" });
    expect(await one(Prisma.sql`SELECT count(*)::int AS n FROM dist_bill`)).toEqual({ n: 3 }); // B-2, B-3 not in the extract: kept
    expect(await one(Prisma.sql`SELECT count(*)::int AS n FROM dist_receipt`)).toEqual({ n: 1 }); // a pure source table follows the extract
    expect(await one(Prisma.sql`SELECT count(*)::int AS n FROM dist_allocation`)).toEqual({ n: 2 }); // a table not in the file is left alone
  });

  it("a partial extract removes nothing; a table that cannot be read is logged as failed and the rest goes on", async () => {
    await importExtract(db, EXTRACT);
    const res = await importExtract(db, { source: "test", partial: true, tables: { dist_receipt: [], dist_note: "oops", dist_jv: [{ id: "J9", projectId: "P1", kind: "P JV", amount: 1 }] } });
    expect(await one(Prisma.sql`SELECT count(*)::int AS n FROM dist_receipt`)).toEqual({ n: 2 });
    expect(res.find((r) => r.table === "dist_note")).toMatchObject({ ok: false, rows: 0, note: "dist_note: not a list of rows" });
    expect(await one(Prisma.sql`SELECT count(*)::int AS n FROM dist_note`)).toEqual({ n: 2 });
    expect(await one(Prisma.sql`SELECT count(*)::int AS n FROM dist_jv`)).toEqual({ n: 3 });
    expect(await one(Prisma.sql`SELECT count(*)::int AS n FROM dist_sync_run WHERE source = 'test'`)).toEqual({ n: 19 });
  });
});

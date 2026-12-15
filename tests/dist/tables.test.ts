// Every Distribution Projects table source, run on PGlite against the migration as written (so a wrong column or cast
// fails here, not on the site), with the figures the pages show.
import { beforeAll, describe, expect, it } from "vitest";
import { TABLES } from "../../lib/tables/defs.ts";
import { DIST_ROLES, DIST_TABLES } from "../../lib/tables/defs-dist.ts";
import { mayRead } from "../../lib/tables/handlers.ts";
import { defaultParams, parseTableParams } from "../../lib/tables/params.ts";
import { fetchFacet, fetchRows } from "../../lib/tables/query.ts";
import { importExtract } from "../../lib/dist/store.ts";
import { EXTRACT, freshDb } from "./_db.ts";

let db: Awaited<ReturnType<typeof freshDb>>;
beforeAll(async () => {
  db = await freshDb();
  await db.pg.exec(`INSERT INTO users (id, email, name) VALUES ('u1', 'owner@example.com', 'Owner One')`);
  await importExtract(db, EXTRACT);
  await db.pg.exec(`UPDATE dist_bill SET owner_user_id = 'u1' WHERE bill_no = 'B-3'`);
}, 60_000);

const rows = async (name: keyof typeof DIST_TABLES, key = "") => {
  const def = DIST_TABLES[name];
  return (await fetchRows(def, { ...defaultParams(def, "DIST", key), size: 100 }, db.env)).rows;
};

describe("distribution tables", () => {
  it("are registered under their own name, for the Distribution readers only, and open with no filter", async () => {
    for (const [name, def] of Object.entries(DIST_TABLES)) {
      expect(def.name).toBe(name);
      expect(TABLES[name as keyof typeof TABLES]).toBe(def);
      expect(def.roles).toBe(DIST_ROLES);
      expect(new Set(def.columns.map((c) => c.key)).size, name).toBe(def.columns.length);
      expect(defaultParams(def, "DIST", "")).toMatchObject({ filters: {}, q: "" }); // ground rule 6: no saved filters
    }
    expect([...DIST_ROLES].sort()).toEqual(["accounts", "admin", "audit", "developer", "director", "projects"]);
    for (const [role, may] of [["viewer", false], ["costing", false], [null, false], ["audit", true], ["projects", true]] as const) expect(await mayRead(DIST_TABLES["dist-bills"], async () => role), String(role)).toBe(may);
  });

  it("every source runs, pages and gives filter choices", async () => {
    for (const def of Object.values(DIST_TABLES)) {
      const p = defaultParams(def, "DIST", "");
      const out = await fetchRows(def, { ...p, q: "a" }, db.env);
      expect(out.total, def.name).toBeGreaterThanOrEqual(0);
      const col = def.columns.find((c) => c.kind === "text" || c.kind === "bool" || c.kind === "day")!;
      expect((await fetchFacet(def, col.key, p, "", 0, db.env)).options.length, def.name).toBeGreaterThan(0);
    }
  });

  it("projects: LOA, billed, balance to bill, bill-wise OS, retention not yet released (Rs lakh)", async () => {
    const [p1, p2] = await rows("dist-projects");
    expect(p1).toMatchObject({ id: "P1", loa: 5000, billed: 1500, toBill: 3500, os: 600, retention: 75, openBills: 1, hod: null });
    expect(p2).toMatchObject({ id: "P2", billed: 200, toBill: 1800, os: 200, openBills: 1 });
  });

  it("a project's page (phase P4) opens each step's table on that project: the filter is one the tables take", async () => {
    for (const name of ["dist-progress", "dist-material", "dist-contractors", "dist-bills", "dist-receipts", "dist-retention", "dist-flags"] as const) {
      const def = DIST_TABLES[name];
      const p = parseTableParams(def, new URLSearchParams([["machine", "DIST"], ["f.project", "Project Two"]]));
      expect(p.filters, name).toMatchObject({ project: ["Project Two"] });
      for (const r of (await fetchRows(def, p, db.env)).rows) expect(r.project, name).toBe("Project Two");
    }
    const def = DIST_TABLES["dist-projects"];
    expect((await fetchRows(def, parseTableParams(def, new URLSearchParams([["machine", "DIST"], ["f.id", "P2"]])), db.env)).rows.map((r) => r.name)).toEqual(["Project Two"]);
    expect(def.columns.find((c) => c.key === "name")).toMatchObject({ href: "dist/project", hrefKey: "id" });
  });
  it("OS by state or category; a project with no category reads (not given), not a blank row", async () => {
    expect(await rows("dist-os-by")).toEqual([{ grp: "Bihar", projects: 1, openBills: 1, os: 600 }, { grp: "Assam", projects: 1, openBills: 1, os: 200 }]);
    expect((await rows("dist-os-by", "category")).map((r) => r.grp)).toEqual(["RDSS", "(not given)"]);
  });

  it("open bills only, oldest first; a user's own bills by scope key", async () => {
    const all = await rows("dist-bills");
    expect(all.map((r) => r.billNo)).toEqual(["B-1", "B-3"]);
    expect(all[0]).toMatchObject({ project: "Project One", partyBillNo: "NOT MENTIONED", amount: 1000, allocated: 400, balance: 600, stage: "Followup Yet To Do", owner: null, nextDate: null });
    expect(all[0].daysOpen).toBeGreaterThan(1306);
    expect((await rows("dist-bills", "u1")).map((r) => [r.billNo, r.owner])).toEqual([["B-3", "Owner One"]]);
  });

  it("receipts with what is not yet matched to bills; by month, client, project", async () => {
    expect((await rows("dist-receipts")).map((r) => [r.id, r.amount, r.allocated, r.unallocated, r.client])).toEqual([["R1", 950, 900, 50, "Utility A"], ["R2", 100, 0, 100, "Utility B"]]);
    expect(await rows("dist-received-by")).toEqual([{ grp: "2026-10", receipts: 1, amount: 950 }, { grp: "2026-09", receipts: 1, amount: 100 }]);
    expect((await rows("dist-received-by", "client")).map((r) => r.grp).sort()).toEqual(["Utility A", "Utility B"]);
  });

  it("site progress and locations: JMR done but survey not done, and no HOD / supervisor", async () => {
    const p1 = (await rows("dist-progress")).find((r) => r.id === "P1")!;
    expect(p1).toMatchObject({ locations: 4, surveyDone: 2, jmrDone: 2, closed: 1, closedPct: 25, lastConsumption: "2026-10-17" });
    expect((await rows("dist-progress")).find((r) => r.id === "P2")).toMatchObject({ locations: 0, closedPct: null, lastConsumption: null });
    expect((await rows("dist-locations", "jmr")).map((r) => r.locCode)).toEqual(["LOC-2"]);
    expect((await rows("dist-locations", "nosup")).map((r) => r.locCode).sort()).toEqual(["LOC-2", "LOC-3"]);
    expect(await rows("dist-locations")).toHaveLength(4);
    expect(await rows("dist-consumption-days")).toMatchObject([{ day: "2026-10-17", project: "Project One", items: 2, lines: 2 }]);
  });

  it("material: BOQ not ordered (Sasaram: 4.03 of 19.42 ordered), issued above BOQ, a missing sale rate said in words", async () => {
    const m = await rows("dist-material");
    const i1 = m.find((r) => r.itemCode === "I1")!;
    const i2 = m.find((r) => r.itemCode === "I2")!;
    expect(i1).toMatchObject({ boqQty: 19.42, orderedQty: 4.03, rateMissing: false, saleRate: 1000, boqValue: 0.19 });
    expect(i1.toOrder).toBeCloseTo(15.39);
    expect(i2).toMatchObject({ boqQty: 10, orderedQty: null, toOrder: 10, issuedQty: 12, overIssued: 2, consumedQty: 5, notConsumed: 7, rateMissing: true, saleRate: null, boqValue: null, issueValue: 6 });
  });

  it("contractors: paid above bills, and no fund requirement for one overpaid (DP-B-02); bill qty against ERP consumption (DP-B-01)", async () => {
    const c = await rows("dist-contractors");
    expect(c.find((r) => r.contractor === "Contractor Two")).toMatchObject({ withMaterial: false, billed: 243, paid: 268.5, os: -25.5, excessPaid: 25.5, fundReq: 0 });
    expect(c.find((r) => r.contractor === "Contractor One")).toMatchObject({ billed: 270.33, paid: 200, excessPaid: 0, fundReq: 70.33 });
    const items = await rows("dist-contractor-items");
    expect(items[0]).toMatchObject({ contractor: "Contractor One", itemCode: "I1", billedQty: 14308, consumedQty: 3312, gap: 10996, status: "Billed more than consumed" });
    expect(items.find((r) => r.itemCode === "I2")).toMatchObject({ billedQty: 0, consumedQty: 5, status: "OK" });
  });

  it("retention status in words; PV notes; fund advices", async () => {
    expect(Object.fromEntries((await rows("dist-retention")).map((r) => [r.id, r.status]))).toEqual({ T1: "Claimable – not claimed", T2: "Claimable date not given", T3: "Released" });
    expect((await rows("dist-pv-notes")).map((r) => [r.id, r.kind, r.amount, r.project])).toEqual([["N2", "PV-DN", 20, "Project Two"]]);
    expect(await rows("dist-funds")).toMatchObject([{ adviceNo: "ADV-1", project: "Project One", amount: 40, status: "running" }]);
  });
});

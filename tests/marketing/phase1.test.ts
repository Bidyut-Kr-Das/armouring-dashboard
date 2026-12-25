// Marketing module, phase 1: the acceptance checks of docs/marketing/03-Developer-Guide.md §13 (1–5) and the rules of
// §1, §4, §5.1, §8 (MD mail 14-Dec-26).
import { describe, expect, it, vi } from "vitest";
import { REGISTERS } from "../../lib/marketing/registers.ts";
import { dueBand, daysLeft, DEFAULT_RULES, istToday, rulesFrom } from "../../lib/marketing/rules.ts";
import { canMove, CLOSED_STAGES, STAGES, TRANSITIONS } from "../../lib/marketing/stages.ts";
import { sheetDay, statusSheetTender } from "../../lib/marketing/status-sheet.ts";
import { MARKETING_TABLES } from "../../lib/tables/defs-marketing.ts";

vi.setConfig({ testTimeout: 60_000 });

describe("rules and days left (§5.1, §6)", () => {
  it("counts days left on the IST date: it changes at midnight IST, not UTC (§13.2)", () => {
    expect(istToday(new Date("2026-12-14T18:29:59Z"))).toBe("2026-12-14");
    expect(istToday(new Date("2026-12-14T18:30:00Z"))).toBe("2026-12-15");
    expect(daysLeft("2026-12-21", "2026-12-14")).toBe(7);
    expect(daysLeft("2026-12-21", "2026-12-15")).toBe(6);
    expect(daysLeft(null, "2026-12-14")).toBeNull();
  });
  it("red at or below days_left_red, amber at or below days_left_amber", () => {
    expect([7, 8, 15, 16, -2].map((d) => dueBand(d))).toEqual(["Red", "Amber", "Amber", "OK", "Red"]);
    expect(dueBand(8, { ...DEFAULT_RULES, days_left_red: 10 })).toBe("Red");
  });
  it("keeps the guide's seed values for anything missing or malformed", () => {
    expect(DEFAULT_RULES).toEqual({ days_left_red: 7, days_left_amber: 15, price_unopened_days: 90, bg_refund_days: 180, reg_renewal_days: 30, cost_variance_pct: 10, certificate_reminder_days: 7, qr_trial_size: 10, award_missed_days: 180 });
    expect(rulesFrom({ days_left_red: 5, days_left_amber: "x", bg_refund_days: -1 })).toMatchObject({ days_left_red: 5, days_left_amber: 15, bg_refund_days: 180 });
  });
});

describe("stage flow (§4)", () => {
  it("allows only the guide's moves", () => {
    expect(canMove("New", "Under review")).toBe(true);
    expect(canMove("New", "Submitted")).toBe(false);
    expect(canMove("Submitted", "L1")).toBe(false);
    expect(canMove("Price opened", "L1")).toBe(true);
    expect(TRANSITIONS["Order received"]).toEqual(["Contract"]);
    expect(CLOSED_STAGES).toEqual(["No bid", "Dropped", "Not L1", "Contract", "Cancelled", "Bid validity expired"]);
    for (const s of STAGES) for (const to of TRANSITIONS[s]) expect(STAGES).toContain(to);
  });
});

describe("Tender Status Sheet import (§8)", () => {
  it("reads both date forms, day first", () => {
    expect(sheetDay("31-Jul-2023")).toBe("2023-07-31");
    expect(sheetDay("31/07/2023")).toBe("2023-07-31");
    expect(sheetDay("05/06/2024 14:30:00")).toBe("2024-06-05");
    expect(sheetDay("31/02/2024")).toBeNull();
    expect(sheetDay("soon")).toBeNull();
  });
  const row = {
    Timestamp: "12/06/2024 10:15:00", "Tender For": "LASER", "Type of Tender": "Open", "Tender No / NIT No with Date": "NIT-77 dt 01/06/2024", "Name of Work / Item Description": "AB cable",
    "Total Quantity in Meter": "1,50,000", "Name of the Client": "WBSEDCL", "Last Date of Submission": "30-Jun-2024", "Tender Opening Date": "01/07/2024", "Cost of Tender / Tender Fee": "5000",
    "EMD Amount": "2,00,000", "Estimated Cost": "", "Bid Validity (in Days)": "180", "Contract Period in Days": "365", "Website Link": "https://example.com/t", "tender participated": "YES", "COSTING ATTACHED": "Yes",
  };
  it("maps the sheet's columns to the tender fields", () => {
    expect(statusSheetTender(row, "Project")).toEqual({
      stage: "Submitted",
      values: { source: "Project", source_id: "status-sheet:12/06/2024 10:15:00", company: "LASER", tender_type: "Open", nit_no: "NIT-77 dt 01/06/2024", work_description: "AB cable", quantity: 150000, unit: "m",
        client_name: "WBSEDCL", last_submission_date: "2024-06-30", opening_date: "2024-07-01", tender_fee: 5000, emd_amount: 200000, estimated_cost: null, bid_validity_days: 180, contract_period_days: 365,
        document_link: "https://example.com/t", costing_attached: true },
    });
    expect(statusSheetTender({ ...row, "tender participated": "No" }, "Project")?.stage).toBe("No bid");
    expect(statusSheetTender({ ...row, "tender participated": "" }, "Project")?.stage).toBe("New");
    expect(statusSheetTender({ ...row, Timestamp: "" }, "Project")).toBeNull();
  });
});

describe("lists", () => {
  it("are for signed-in readers only, with unique column keys", () => {
    for (const d of Object.values(MARKETING_TABLES)) {
      expect(d.roles, d.name).toEqual([]);
      expect(new Set(d.columns.map((c) => c.key)).size, d.name).toBe(d.columns.length);
    }
  });
});

describe("navigation (§2)", async () => {
  const { locate, sideFor, stages, visibleStages } = await import("../../lib/nav.ts");
  const { MARKETING_PAGES } = await import("../../lib/marketing/pages.ts");
  const { TABLES } = await import("../../lib/tables/defs.ts");
  it("puts Marketing before Enquiry, each page listed once", () => {
    expect(stages("kgp").map((s) => s.key).filter((k) => k === "marketing" || k === "enquiry")).toEqual(["marketing", "enquiry"]); // 0 Purchase and 0 Logistics came between (user, 16-Dec-26)
    expect(locate("kgp", "/marketing/tenders/12").stage?.key).toBe("marketing");
    expect(locate("kgp", "/flow/tenders").stage?.key).toBe("marketing");
    expect(visibleStages("kgp").flatMap((s) => s.subs.map((t) => t.path))).not.toContain("/flow/tenders"); // a copy of Tender desk (user, 25-Dec-26)
    const side = sideFor("kgp", "/marketing")!.find((i) => i.label === "Marketing desk")!.children!.map((i) => i.path);
    expect(side).toEqual(["/marketing", ...MARKETING_PAGES.map((p) => `/marketing/${p.slug}`), "/marketing/rules"]);
    expect(new Set(side).size).toBe(side.length);
  });
  it("has a registered table and a known register behind every panel", () => {
    for (const p of MARKETING_PAGES)
      for (const panel of p.panels) {
        expect(TABLES, panel.table).toHaveProperty(panel.table);
        for (const r of [panel.edit, panel.add?.register]) if (r) expect(REGISTERS, r).toHaveProperty(r);
      }
  });
});

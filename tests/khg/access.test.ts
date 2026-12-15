// The view-only "capgoods" login (Puja, 14-Dec-26): the Capital goods purchase page of Cable mfg unit new and its tables only.
import { describe, expect, it } from "vitest";
import { onlyPath, viewOnly } from "../../lib/access/roles.ts";
import { khgHomeOf, khgSectionPath, mayOpenKhgSection } from "../../lib/khg-unit/access.ts";
import { KHG_SECTIONS } from "../../lib/khg-unit/sections.ts";
import { mayRead } from "../../lib/tables/handlers.ts";
import { KHG_TABLES, KHG_TABLE_NAMES } from "../../lib/tables/defs-khg.ts";

const CAP = { role: "capgoods" };
const as = (role: string | null) => async () => role;
/** The tables the capital-goods section shows (its purchase block: the vendors and mails panels unscoped). */
const PURCHASE = ["khg-pending", "khg-checklist", "khg-requirements", "khg-items", "khg-offers", "khg-compare", "khg-quotations", "khg-mails", "khg-vendors"] as const;

describe("capgoods: Cable mfg unit new sections", () => {
  it("opens the Capital goods purchase section only; admin and directors open every one", () => {
    expect(KHG_SECTIONS[0].slug).toBe("capital-goods"); // /kgp/khg-unit opens on it
    expect(onlyPath("capgoods")).toBe(khgSectionPath("capital-goods"));
    expect(viewOnly(CAP)).toBe(true);
    for (const s of KHG_SECTIONS) {
      expect(mayOpenKhgSection(CAP, s.slug), s.slug).toBe(s.slug === "capital-goods");
      expect(mayOpenKhgSection({ role: "admin" }, s.slug), s.slug).toBe(true);
      expect(mayOpenKhgSection({ role: "director" }, s.slug), s.slug).toBe(true);
      for (const r of ["viewer", "cards", "asset", "costing", "it"]) expect(mayOpenKhgSection({ role: r }, s.slug), `${r} ${s.slug}`).toBe(false);
      expect(mayOpenKhgSection(null, s.slug)).toBe(false);
    }
  });

  it("another section sends capgoods to its page; nobody else is sent anywhere", () => {
    expect(khgHomeOf(CAP)).toBe("/kgp/khg-unit/capital-goods");
    for (const r of ["admin", "director", "viewer", "cards", "asset"]) expect(khgHomeOf({ role: r }), r).toBeNull();
    expect(khgHomeOf(null)).toBeNull();
  });
});

describe("capgoods: KHG tables", () => {
  it("reads the tables of the Capital goods purchase page", async () => {
    for (const t of PURCHASE) {
      expect(await mayRead(KHG_TABLES[t], as("capgoods")), t).toBe(true);
      expect(await mayRead(KHG_TABLES[t], as("director")), t).toBe(true);
      expect(await mayRead(KHG_TABLES[t], as("viewer")), t).toBe(false);
      expect(await mayRead(KHG_TABLES[t], as(null)), t).toBe(false);
    }
  });

  it("no other KHG table: engineers, call list, sites, layout", async () => {
    const others = KHG_TABLE_NAMES.filter((t) => !(PURCHASE as readonly string[]).includes(t));
    expect(others).toEqual(expect.arrayContaining(["khg-engineers", "khg-calls-due", "khg-call-log", "khg-alerts", "khg-lf-entries", "khg-shed-blocks"]));
    for (const t of others) {
      expect(await mayRead(KHG_TABLES[t], as("capgoods")), t).toBe(false);
      expect(await mayRead(KHG_TABLES[t], as("admin")), t).toBe(true);
    }
  });
});

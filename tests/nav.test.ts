import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { pageKeyOf, rolePages } from "../lib/access/pages";
import { ROLE_KEYS } from "../lib/access/roles";
import { locate, pathOf, SIDE_TABS, sideActive, sideFor, sideTabOf, stages, visibleStages } from "../lib/nav";
import { KHG_SECTIONS } from "../lib/khg-unit/sections";
import { TENDER_PAGES } from "../lib/tender/pages";
import nextConfig from "../next.config";

describe("navigation", () => {
  it("a department's own address leads to its first page before anything is drawn, never by a page that redirects (black screen, 25-Dec-26)", async () => {
    const to = new Map((await nextConfig.redirects!()).map((r) => [r.source, r.destination]));
    for (const s of ["contract", "logistics", "sales", "asset"]) expect(to.get(`/${s}`)).toBe(`/${s}/${TENDER_PAGES.find((p) => p.stage === s)!.slug}`);
    expect(to.get("/:plant(kgp|dhulagori)/khg-unit")).toBe(`/:plant/khg-unit/${KHG_SECTIONS[0].slug}`);
    for (const s of stages("kgp")) if (to.has(s.subs[0].path)) expect(existsSync(`app${s.subs[0].path}/page.tsx`), s.key).toBe(false);
  });

  it("finds stage and sub-tab for plant pages and company-wide (/flow) pages", () => {
    expect(locate("kgp", "/kgp/club-run/inbox").sub?.label).toBe("Club & Run");
    expect(locate("kgp", "/kgp/factory").sub?.label).toBe("Factory home");
    expect(locate("kgp", "/kgp/factory/orders/P1").stage?.key).toBe("contract");
    expect(locate("kgp", "/flow/quotations").stage?.key).toBe("quotation");
    expect(pathOf("dhulagori", locate("dhulagori", "/quotation").sub!)).toBe("/quotation"); // company-wide
    expect(locate("kgp", "/gtp").stage).toBeNull(); // the GTP page is removed (user, 16-Dec-26)
    expect(locate("kgp", "/flow").stage).toBeNull();
    expect(sideTabOf("kgp", "/flow/profit")?.label).toBe("Flow overview");
    expect(sideTabOf("kgp", "/flow/enquiries")).toBeNull();
    expect(locate("dhulagori", "/dhulagori/capacity").stage).toBeNull(); // extra pages hidden from nav (user, 12-Dec-26)
  });

  it("sidebar: the stage's sub-processes, their sub-tabs under them", () => {
    const prod = sideFor("kgp", "/kgp/cards/labour")!;
    expect(prod.map((i) => i.label)).toContain("Club & Run");
    expect(prod.find((i) => i.label === "Cards")?.children?.map((i) => i.label)).toContain("Drum assembly");
    expect(sideFor("kgp", "/flow/profit")?.length).toBe(4);
    expect(sideFor("kgp", "/admin/users")?.map((i) => i.label)).toContain("Users");
    expect(sideFor("kgp", "/kgp/factory/orders")?.map((i) => i.label)).toContain("Orders");
    expect(sideFor("kgp", "/masters/escalation")?.map((i) => i.label)).toContain("Escalation matrix"); // a root master (user, 23-Dec-26)
    // 0 Purchase > Packing material > Drum (user, 22-Dec-26).
    expect(locate("kgp", "/purchase/packing-material/drum").stage?.key).toBe("purchase");
    // Orders to place, order tracker and receipts (guide of 23-Dec-26): one sub-page lit at a time.
    expect(sideFor("kgp", "/purchase/packing-material/drum")?.map((i) => [i.label, i.children?.map((c) => c.label)])).toEqual([["Packing material", ["Drum orders to place", "Drum order tracker", "Drum receipts"]]]);
    for (const p of ["/purchase/packing-material/drum/to-order", "/purchase/packing-material/drum/receipts"]) expect(locate("kgp", p).stage?.key).toBe("purchase");
    // 10 Sales > Supply history, after 9 and no longer on Masters (user, 23-Dec-26).
    expect(stages("kgp").slice(-7).map((s) => s.label)).toEqual(["Dispatch instruction", "Sales", "HR", "Legal", "Management", "Asset", "Settings"]);
    expect(sideFor("kgp", "/sales/supply-history")?.map((i) => [i.label, i.children?.map((c) => c.label)])).toContainEqual(["Sales desk", ["Supply history"]]);
    expect(JSON.stringify(sideFor("kgp", "/masters/rates"))).not.toContain("supply-history");
    // Manufacturing clearance is under 4 MC and Inspection offers under 6 Inspection call, not under 3 Contract; the Contract desk's access opens them (user, 23-Dec-26).
    expect(sideFor("kgp", "/contract/mc")?.map((i) => i.label)).toEqual(["MC to production order", "Manufacturing clearance", "BOM checks"]);
    expect(sideFor("kgp", "/contract/inspection-offers")?.map((i) => i.label)).toEqual(["Offers to raise", "Inspection offers"]);
    expect(JSON.stringify(sideFor("kgp", "/contract/sales-contract"))).not.toMatch(/contract\/(mc|inspection-offers)/);
    expect(sideFor("kgp", "/contract/mc", (k) => k === "/contract")?.map((i) => i.label)).toEqual(["Manufacturing clearance"]);
    expect(pageKeyOf("/contract/mc")).toBe("/contract");
  });

  it("each unnumbered tab is in its department, or is a Company page (user, 24-Dec-26)", () => {
    const at = (p: string) => locate("kgp", p).stage?.key ?? sideTabOf("kgp", p)?.label;
    expect(["/contacts", "/emails-review", "/masters/rates", "/dist/followup"].map(at)).toEqual(["marketing", "enquiry", "settings", "sales"]);
    expect(SIDE_TABS.map((t) => t.label)).toEqual(["Flow overview"]);
    expect(["/hr/recruitment", "/legal/cards", "/management/meeting", "/asset"].map(at)).toEqual(["hr", "legal", "management", "asset"]);
    // The page keys, so the grants given on them, are unchanged.
    for (const p of ["/contacts", "/emails-review", "/masters", "/dist", "/hr", "/legal", "/management", "/asset"]) expect(pageKeyOf(p)).toBe(p);
  });

  it("every stage has a plain name, no number, and a colour far from every other (app/departments.css; user, 24-Dec-26)", () => {
    const css = readFileSync(new URL("../app/departments.css", import.meta.url), "utf8");
    const colours = [...stages("kgp").map((s) => s.key), "company"].map((key) => {
      const [l, c, h] = css.match(new RegExp(`data-dept="${key}"\\] \\{ --l: ([\\d.]+); --c: ([\\d.]+); --h: (\\d+);`))!.slice(1).map(Number);
      return { key, lab: [l, c * Math.cos((h * Math.PI) / 180), c * Math.sin((h * Math.PI) / 180)] };
    });
    for (const [i, a] of colours.entries())
      for (const b of colours.slice(i + 1)) expect(Math.hypot(...a.lab.map((v, k) => v - b.lab[k])), `${a.key} and ${b.key}`).toBeGreaterThan(0.069);
    for (const s of stages("kgp")) expect(s.label).not.toMatch(/\d/);
  });

  it("Settings holds the masters, connectors and admin pages, and only the admin and the developers see it (user, 24-Dec-26)", () => {
    const at = (p: string) => locate("kgp", p).stage?.key;
    for (const p of ["/masters/rates", "/masters/escalation", "/kgp/connectors", "/admin/users", "/admin/feedback", "/dev/access"]) expect(at(p), p).toBe("settings");
    for (const p of ["/masters/auto-quotation", "/masters/cost-sheet", "/masters/review"]) expect(at(p), p).toBe("quotation"); // daily work
    const seen = (role: string) => visibleStages("kgp", (k) => !!rolePages(role)[k]).find((s) => s.key === "settings")?.subs.map((t) => t.label);
    expect(seen("admin")).toEqual(["Masters", "Escalation matrix", "Connectors", "Feedback", "Unanswered questions", "Users", "Usage log", "WhatsApp log", "Page status"]);
    for (const r of ROLE_KEYS) if (r !== "admin" && r !== "developer") expect(seen(r), r).toBeUndefined();
    expect(visibleStages("kgp").at(-1)?.subs.at(-1)?.label).toBe("Page access"); // a developer has every page
    expect(sideFor("kgp", "/masters/rates", (k) => !!rolePages("quotation")[k])).toBeNull();
    expect(visibleStages("kgp", (k) => !!rolePages("quotation")[k]).find((s) => s.key === "quotation")?.subs.map((t) => t.label)).toContain("Auto quotation");
  });

  it("lists a page once: no sub-process repeats a label within its stage", () => {
    for (const s of stages("kgp")) {
      const labels = s.subs.flatMap((t) => [t.label, ...(t.side ?? []).map((i) => i.label)]);
      expect(new Set(labels).size, s.key).toBe(labels.length);
    }
  });

  it("marks the sidebar entry shown, exact entries only on their own page", () => {
    const [plan, inbox] = sideFor("kgp", "/kgp/club-run")!.find((i) => i.label === "Club & Run")!.children!;
    const q = new URLSearchParams();
    expect(sideActive("kgp", "/kgp/club-run", q, plan)).toBe(true);
    expect(sideActive("kgp", "/kgp/club-run/inbox", q, plan)).toBe(false);
    expect(sideActive("kgp", "/kgp/club-run/inbox", q, inbox)).toBe(true);
    expect(pathOf("kgp", { path: "/cards" })).toBe("/kgp/cards/production");
    expect(pathOf("kgp", { path: "/flow/tenders", abs: true })).toBe("/flow/tenders");
  });
});

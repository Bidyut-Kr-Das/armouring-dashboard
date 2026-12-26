import { describe, expect, it } from "vitest";
import { ACCESS_PAGES, ACCESS_SECTIONS, apiPageOf, canRead, canWrite, firstPage, grantsOf, isOpenPath, pageKeyOf } from "../../lib/access/pages.ts";

describe("page access", () => {
  it("lists each page once, under its section", () => {
    const keys = ACCESS_PAGES.map((p) => p.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(ACCESS_SECTIONS[0].label).toBe("Marketing");
  });
  it("turns the saved rows into grants; a person kept to his own dockets keeps only the Enquiry desk", () => {
    const rows = [{ page: "/club-run", write: false }, { page: "/cards", write: true }, { page: "col:costing", write: false }];
    expect(grantsOf("someone@example.com", rows)).toEqual({ "/club-run": "read", "/cards": "write", "col:costing": "read" });
    expect(grantsOf(null, [])).toEqual({});
    const own = grantsOf(" LaserEntry.Two@gmail.com ", rows);
    expect(own["/enquiry"]).toBe("write");
    expect(own["/club-run"]).toBeUndefined();
    expect(own["/cards"]).toBeUndefined();
    expect(own["col:costing"]).toBeUndefined();
  });
  it("maps a URL to its page", () => {
    expect(pageKeyOf("/marketing/tenders/12")).toBe("/marketing");
    expect(pageKeyOf("/enquiry/docket/ENQ-1")).toBe("/enquiry");
    expect(pageKeyOf("/flow/tenders")).toBe("/flow/tenders");
    expect(pageKeyOf("/flow/profit")).toBe("/flow");
    expect(pageKeyOf("/kgp/cards/rules")).toBe("/cards");
    expect(pageKeyOf("/dhulagori/club-run/lots")).toBe("/club-run");
    expect(pageKeyOf("/kgp/factory/mails")).toBe("/factory/mails");
    expect(pageKeyOf("/admin/users")).toBe("/admin/users");
    expect(pageKeyOf("/purchase/packing-material/drum")).toBe("/purchase"); // opened by the Purchase grant
    expect(pageKeyOf("/sales/supply-history")).toBe("/sales");
    expect(pageKeyOf("/masters/escalation")).toBe("/masters"); // a root master: read with Masters, changed by the admin and the developers
    expect(pageKeyOf("/dev/access")).toBeNull();
    expect(pageKeyOf("/cards")).toBeNull(); // plant pages need a plant
  });
  it("reads and writes by grant; a developer has all, an admin only its grants", () => {
    const u = { role: "admin", pages: { "/marketing": "read", "/cards": "write" } as const };
    expect(canRead(u, "/marketing")).toBe(true);
    expect(canWrite(u, "/marketing")).toBe(false);
    expect(canWrite(u, "/cards")).toBe(true);
    expect(canRead(u, "/enquiry")).toBe(false);
    expect(canRead(u, null)).toBe(false);
    expect(canWrite({ role: "developer", pages: {} }, null)).toBe(true);
    expect(canRead(null, "/marketing")).toBe(false);
  });
  it("lands on the first readable page", () => {
    expect(firstPage({ role: "viewer", pages: { "/cards": "read" } })).toBe("/kgp/cards/production");
    expect(firstPage({ role: "viewer", pages: {} })).toBeNull();
  });
  it("keeps sign-in, mailed links and page APIs apart", () => {
    expect(isOpenPath("/login")).toBe(true);
    expect(isOpenPath("/enquiry/followup/abc")).toBe(true);
    expect(isOpenPath("/enquiry")).toBe(false);
    // the MCP connector's sign-in discovery: read by Claude before any login
    expect(isOpenPath("/.well-known/oauth-protected-resource")).toBe(true);
    expect(isOpenPath("/.well-known/oauth-authorization-server")).toBe(true);
    expect(apiPageOf("/api/gtp/generate")).toBe("/enquiry");
    expect(apiPageOf("/api/tables/x")).toBeUndefined();
    // Scheduler routes carry Bearer JOB_SECRET, not a session: the proxy must let them reach their own check.
    expect(apiPageOf("/api/gtp/docket")).toBeUndefined();
    expect(apiPageOf("/api/marketing/tenders/sync")).toBeUndefined();
    expect(apiPageOf("/api/enquiry/mail-feed")).toBeUndefined();
    expect(apiPageOf("/api/enquiry/item-doc")).toBe("/enquiry");
    expect(apiPageOf("/api/marketing/tenders")).toBe("/marketing");
    // tender desk: workers and scheduler are session-free, the admin's sync and the data APIs are the page's
    expect(apiPageOf("/api/tender-desk/webhook/automation")).toBeUndefined();
    expect(apiPageOf("/api/tender-desk/sync/nic")).toBeUndefined();
    expect(apiPageOf("/api/tender-desk/sync-dockets")).toBeUndefined();
    expect(apiPageOf("/api/tender-desk/sync")).toBe("/tender-desk");
    expect(apiPageOf("/api/tender-desk/tenders")).toBe("/tender-desk");
    expect(apiPageOf("/api/tender-desk/column-groups/3")).toBe("/tender-desk");
    expect(apiPageOf("/api/tender-desk/mcp")).toBeUndefined(); // x-api-key, checked by the route
    // The old app's paths (next.config.ts rewrites) reach the proxy unmapped: session-free, the route checks its caller.
    expect(apiPageOf("/api/webhook/automation")).toBeUndefined();
    expect(apiPageOf("/api/sync-dockets")).toBeUndefined();
  });
});

describe("the role enum", () => {
  it("lists the same roles as ROLE_DEFS", async () => {
    const { Role } = await import("../../lib/generated/prisma/enums.ts");
    const { ROLE_KEYS } = await import("../../lib/access/roles.ts");
    expect(Object.values(Role).sort()).toEqual([...ROLE_KEYS].sort());
  });
});

describe("tables and plant pages", () => {
  it("reads a table on any page that shows it", async () => {
    const { canReadTable, tablePages } = await import("../../lib/access/pages.ts");
    const { TABLES } = await import("../../lib/tables/defs.ts");
    // dev-* tables have no page: developers only.
    for (const t of Object.keys(TABLES)) if (!t.startsWith("dev-")) expect(tablePages(t), t).not.toEqual([]);
    expect(tablePages("dev-access")).toEqual([]);
    expect(tablePages("tq-log-ready")).toEqual(["/logistics"]);
    expect(canReadTable({ role: "viewer", pages: { "/marketing": "read" } }, "mkt-tenders")).toBe(true);
    expect(canReadTable({ role: "viewer", pages: { "/marketing": "read" } }, "dist-bills")).toBe(false);
    // The drum PO lines are on Purchase > Packing material > Drum; the other drum tables on Drum purchase.
    expect(canReadTable({ role: "viewer", pages: { "/purchase": "read" } }, "dp-po-lines")).toBe(true);
    expect(canReadTable({ role: "viewer", pages: { "/purchase": "read" } }, "dp-requisitions")).toBe(false);
    expect(canReadTable({ role: "viewer", pages: { "/sales": "read" } }, "tq-supply-history")).toBe(true);
    expect(canReadTable({ role: "viewer", pages: { "/sales": "read" } }, "tq-performance")).toBe(false);
    expect(canReadTable({ role: "developer", pages: {} }, "anything")).toBe(true);
  });
  it("checks a plant's extra pages as Club & Run", () => {
    expect(pageKeyOf("/dhulagori/capacity")).toBe("/club-run");
    expect(pageKeyOf("/kgp")).toBe("/club-run");
    expect(pageKeyOf("/kgp/sfg")).toBe("/connectors");
  });
});

describe("role templates", () => {
  it("names only real pages, for every role but the developer", async () => {
    const { rolePages, isPageKey } = await import("../../lib/access/pages.ts");
    const { ROLE_KEYS } = await import("../../lib/access/roles.ts");
    for (const r of ROLE_KEYS) for (const k of Object.keys(rolePages(r))) expect(isPageKey(k), `${r} ${k}`).toBe(true);
    expect(rolePages("cards")).toEqual({ "/cards": "read" });
    expect(rolePages("hr")).toEqual({ "/hr": "write" }); // HR: Recruitment only (user, 21-Dec-26)
    expect(rolePages("viewer")).not.toHaveProperty("/hr"); // candidates' personal data: not a work page
    expect(rolePages("developer")).toEqual({});
  });
  it("gives Management to no role, and the Meeting Board only to the MD's own login and the developers", async () => {
    const { rolePages, pageKeyOf } = await import("../../lib/access/pages.ts");
    const { ROLE_KEYS } = await import("../../lib/access/roles.ts");
    const { mayOpenBoard } = await import("../../lib/meeting/board.ts");
    const { MD_EMAIL } = await import("../../lib/khg/md.ts");
    for (const r of ROLE_KEYS) expect(rolePages(r), r).not.toHaveProperty("/management");
    expect(pageKeyOf("/management/meeting/board")).toBe("/management");
    expect(mayOpenBoard({ email: MD_EMAIL })).toBe(true);
    // an admin who is not the MD, even when given the page by name
    expect(mayOpenBoard({ email: "someone@example.com" })).toBe(false);
    expect(mayOpenBoard({ email: "someone@example.com", role: "admin" })).toBe(false);
    expect(mayOpenBoard({ email: "someone@example.com", role: "developer" })).toBe(true); // they built it and debug it (user, 23-Dec-26)
    expect(mayOpenBoard(null)).toBe(false);
  });
});

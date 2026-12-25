// Guide section 6 (roles and permissions) as the website's one role model (lib/access/roles.ts).
import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { can, permissionsOf, ROLE_KEYS, rolesWith } from "../../lib/access/roles.ts";
import { DIST_PAGES, DIST_SIDE } from "../../lib/dist/pages.ts";
import { locate, sideFor } from "../../lib/nav.ts";
import { DIST_TABLES } from "../../lib/tables/defs-dist.ts";

const u = (role: string) => ({ role });

describe("distribution roles", () => {
  it("the database Role enum (prisma/schema.prisma) lists exactly the roles of the code", () => {
    const schema = fs.readFileSync(new URL("../../prisma/schema.prisma", import.meta.url), "utf8");
    const list = /enum Role \{([^}]*)\}/.exec(schema)![1].split(/\s+/).filter(Boolean);
    expect(list.sort()).toEqual([...ROLE_KEYS].sort());
  });
  it("MD (admin), directors, projects, accounts and audit read; nobody else", () => {
    expect(rolesWith("view.dist").sort()).toEqual(["accounts", "admin", "audit", "developer", "director", "projects"]);
    expect(can(null, "view.dist")).toBe(false);
  });
  it("follow-up is written by the projects role and the MD; owners are set by directors and the MD; accounts and audit change nothing", () => {
    expect(rolesWith("edit.distFollowup").sort()).toEqual(["admin", "developer", "projects"]);
    expect(rolesWith("edit.distOwner").sort()).toEqual(["admin", "developer", "director"]);
    for (const r of ["accounts", "audit"]) for (const p of ["edit.distFollowup", "edit.distOwner", "approve", "edit.settings"] as const) expect(can(u(r), p), `${r} ${p}`).toBe(false);
    expect(can(u("projects"), "approve")).toBe(false);
    expect(rolesWith("edit.distAudit").sort()).toEqual(["admin", "audit", "developer"]); // guide section 6: audit writes an audit remark on flags, nothing else
    expect(permissionsOf("audit")).toEqual(["view.dist", "edit.distAudit"]);
  });
});

describe("distribution pages", () => {
  it("every page shows registered tables and names its Power BI pages; all 18 Power BI pages are placed", () => {
    for (const p of DIST_PAGES) for (const panel of p.panels) expect(DIST_TABLES, `${p.slug} ${panel.table}`).toHaveProperty(panel.table);
    const placed = new Set(["1", "17", ...DIST_PAGES.flatMap((p) => p.powerBi.match(/\d+/g) ?? [])].map(Number)); // 1 and 17 are also the overview (/dist)
    expect([...placed].sort((a, b) => a - b)).toEqual(Array.from({ length: 18 }, (_, i) => i + 1));
  });
  it("is under 10 Sales, with the module's pages under it (user, 24-Dec-26)", () => {
    expect(locate("kgp", "/dist/followup").stage?.key).toBe("sales");
    expect(locate("kgp", "/dist/bill/B-1").sub?.label).toBe("Distribution projects");
    expect(sideFor("kgp", "/dist")?.find((i) => i.path === "/dist")?.children).toBe(DIST_SIDE);
    expect(DIST_SIDE[0]).toMatchObject({ label: "Overview", path: "/dist", exact: true });
  });
});

// Every door of the GTP module asks who is there. proxy.ts guards /admin only, so each route and action must go through
// a check of lib/gtp/desk.ts (tests/gtp/desk.test.ts proves the checks: a viewer cannot generate). A new route under
// app/api/gtp without an entry here fails this test.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { can, ROLE_DEFS, rolesWith } from "../../lib/access/roles.ts";
import { mayViewGtp, mayWriteGtp } from "../../lib/gtp/desk.ts";

const read = (...p: string[]) => fs.readFileSync(path.join(process.cwd(), ...p), "utf8");

// route -> the checks its handlers must call (write = needs edit.gtp)
const ROUTES: Record<string, string[]> = {
  auto: ["viewBlock(", "startAutoRun("], // GET progress: signed in; POST start: write
  generate: ["generateDoc("], // write
  real: ["realGtpFile("], // signed in
  preview: ["realGtpFile("], // signed in: one Real GTP file, shown in the page
  compare: ["compareInfo(", "runCompare("], // GET the stored comparison: signed in; POST run one: write
  docket: ["jobAuthorized(request)"], // the old app's machine endpoint: Bearer JOB_SECRET
  manager: ["viewBlock(", "gtpManager(", "addGtpCheckItem("], // GET the token: signed in; POST ask / check / add a mistake: write (writeBlock inside)
};

describe("GTP access", () => {
  it("every /api/gtp route goes through its check, with the signed-in user", () => {
    const dirs = fs.readdirSync(path.join(process.cwd(), "app", "api", "gtp")).sort();
    expect(dirs).toEqual(Object.keys(ROUTES).sort());
    for (const dir of dirs) {
      const src = read("app", "api", "gtp", dir, "route.ts");
      for (const check of ROUTES[dir]) expect(src, `${dir}: ${check}`).toContain(check);
      if (dir !== "docket") expect(src, dir).toContain("(await auth())?.user");
    }
  });

  it("the edit.gtp right is what separates a writer from a reader", () => {
    expect(rolesWith("edit.gtp")).toEqual(["admin", "costing", "technical", "developer"]);
    for (const { key: role } of ROLE_DEFS) {
      const user = { email: "someone@example.com", role };
      expect(mayWriteGtp(user), role).toBe(can(user, "edit.gtp") && role !== "asset");
      expect(mayViewGtp(user), role).toBe(!["asset", "cards", "capgoods"].includes(role)); // one-desk roles: asset, the view-only cards and capgoods logins
    }
    expect(mayViewGtp({ role: "admin" })).toBe(false); // no email: not signed in
  });
});

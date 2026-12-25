// The Distribution Projects tables: registered, and who may read them.
import { describe, expect, it } from "vitest";
import { TABLES } from "../../lib/tables/defs.ts";
import { DIST_ROLES, DIST_TABLES } from "../../lib/tables/defs-dist.ts";
import { mayRead } from "../../lib/tables/handlers.ts";
import { defaultParams } from "../../lib/tables/params.ts";

describe("distribution tables", () => {
  it("are registered under their own name, for the Distribution readers only, and open with no filter", async () => {
    for (const [name, def] of Object.entries(DIST_TABLES)) {
      expect(def.name).toBe(name);
      expect(TABLES[name as keyof typeof TABLES]).toBe(def);
      expect(def.roles).toBe(DIST_ROLES);
      expect(new Set(def.columns.map((c) => c.key)).size, name).toBe(def.columns.length);
      expect(defaultParams(def, "DIST", "")).toMatchObject({ filters: {}, text: {}, range: {} }); // ground rule 6: no saved filters
    }
    expect([...DIST_ROLES].sort()).toEqual(["accounts", "admin", "audit", "developer", "director", "projects"]);
    for (const [role, may] of [["viewer", false], ["costing", false], [null, false], ["audit", true], ["projects", true]] as const) expect(await mayRead(DIST_TABLES["dist-bills"], async () => role), String(role)).toBe(may);
  });
});

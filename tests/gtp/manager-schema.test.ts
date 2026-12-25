// The GTP Manager's tables are made on first use (migrations are not run on deploy): the SQL is the migration's, word for word.
import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { MANAGER_SQL, managerSchemaStatements } from "../../lib/gtp/manager-schema.ts";

describe("GTP Manager schema on first use", () => {
  it("is the migration file, split into its statements", () => {
    expect(MANAGER_SQL).toBe(fs.readFileSync(new URL("../../prisma/migrations/20261222250000_gtp_manager/migration.sql", import.meta.url), "utf8"));
    const s = managerSchemaStatements();
    expect(s).toHaveLength(4);
    expect(s.every((x) => /^(CREATE TABLE IF NOT EXISTS|CREATE INDEX IF NOT EXISTS|INSERT INTO gtp_check_item)/.test(x))).toBe(true);
  });
});

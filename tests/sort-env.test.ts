import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseEnv } from "node:util";
import { afterEach, beforeEach, expect, test } from "vitest";

let dir: string, file: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "sort-env-")); file = join(dir, ".env"); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));
const run = (text: string) => {
  writeFileSync(file, text);
  return spawnSync(process.execPath, ["scripts/sort-env.ts", file], { encoding: "utf8" });
};

const CLUTTERED = [
  "\uFEFF# my note", "SMTP_HOST=smtp.gmail.com", "ZZ_OLD_APP=secret-1", "JOB_SECRET=first", "# OLD_KEY=abc",
  'GOOGLE_SERVICE_ACCOUNT_KEY="-----BEGIN', "AUTH_SECRET=not-a-setting", '-----END"', "", "AA_OTHER=a#b=c",
  "JOB_SECRET=secret-2   # shared with n8n", "AUTH_SECRET='s p'", "SMTP_USER=", "DATABASE_URL=postgresql://u:p@h/db?x=1", "",
].join("\r\n");

test("sorts by .env.example, keeps every value, the unknown settings live at the end, and the old file", () => {
  const r = run(CLUTTERED);
  expect(r.status, r.stderr).toBe(0);
  const now = readFileSync(file, "utf8");
  expect({ ...parseEnv(now) }).toEqual({ ...parseEnv(CLUTTERED.slice(1)) });
  const at = ["= REQUIRED =", "\nDATABASE_URL=", "\nAUTH_SECRET='s p'", "= REQUIRED WHEN LIVE =", "\nJOB_SECRET=secret-2", "\nGOOGLE_SERVICE_ACCOUNT_KEY=",
    "= OPTIONAL =", "\nSMTP_USER=", "\nSMTP_HOST=", "= NOT IN .env.example =", "\nAA_OTHER=", "\nZZ_OLD_APP=", "\n# OLD_KEY=abc"].map((s) => now.indexOf(s));
  expect(at).not.toContain(-1);
  expect(at).toEqual([...at].sort((a, b) => a - b));
  const backup = readdirSync(dir).find((f) => f.startsWith(".env.backup-"))!;
  expect(readFileSync(join(dir, backup), "utf8")).toBe(CLUTTERED);
  expect(r.stdout).toMatch(/AA_OTHER\n {2}ZZ_OLD_APP/);
  expect(r.stdout).toMatch(/last one kept \(1\):\n {2}JOB_SECRET/);
  expect(r.stdout).toContain("  CLAUDE_API_KEY");
  expect(r.stdout + r.stderr).not.toMatch(/secret-|s p|BEGIN|postgresql/);
  // a second run changes nothing
  expect(run(now).stdout).toContain("sorted already");
  expect(readFileSync(file, "utf8")).toBe(now);
});

test("writes nothing when a value would change", () => {
  const broken = "words AUTH_SECRET='=\nZED=AUTH_SECRET= y''\nJOB_SECRET=\n"; // a stray quote outside any setting
  const r = run(broken);
  expect(r.status).toBe(1);
  expect(r.stderr).toContain("NOT changed");
  expect(readFileSync(file, "utf8")).toBe(broken);
  expect(readdirSync(dir)).toEqual([".env"]);
});

import { readFileSync } from "node:fs";
import { beforeEach, expect, it, vi } from "vitest";

// No job of vercel.json runs for a caller without the secret, whatever it says it is (user, 25-Dec-26). Asked of the route itself:
// api-guard.test.ts sees only that a check is somewhere in the file.
const query = vi.hoisted(() => vi.fn(() => { throw new Error("the database was asked"); }));
vi.mock("@/lib/db", () => ({ db: new Proxy({}, { get: () => query }), dbFor: query }));
vi.mock("server-only", () => ({}));
vi.mock("@/auth", () => ({ auth: vi.fn() }));

const paths = [...new Set((JSON.parse(readFileSync("vercel.json", "utf8")).crons as { path: string }[]).map((c) => c.path))];

beforeEach(() => {
  vi.stubEnv("JOB_SECRET", "right-job-secret");
  vi.stubEnv("CRON_SECRET", "right-cron-secret");
  vi.stubGlobal("fetch", query);
});

it.each(paths)("%s refuses a call without the secret", { timeout: 60_000 }, async (path) => {
  const { GET } = await import(/* @vite-ignore */ `${process.cwd()}/app${path}/route.ts`);
  for (const authorization of [undefined, "Bearer wrong", "Bearer "])
    for (const query of ["", "?status"]) {
      const res = await GET(new Request(`http://localhost${path}${query}`, { headers: { "user-agent": "vercel-cron/1.0", ...(authorization && { authorization }) } }));
      expect(res.status, `${authorization} ${query}`).toBe(401);
    }
  expect(query).not.toHaveBeenCalled();
});

it("the next batch is started with the secret", async () => {
  const calls = vi.fn(async () => new Response());
  vi.stubGlobal("fetch", calls);
  const { chainNext } = await import("../../lib/tender/job-chain.ts");
  await chainNext({ query: async () => ({ rows: [] }) } as never, "item-masters", "/api/jobs/item-masters");
  expect(new Headers((calls.mock.calls[0] as unknown as [string, RequestInit])[1].headers).get("authorization")).toBe("Bearer right-job-secret");
});

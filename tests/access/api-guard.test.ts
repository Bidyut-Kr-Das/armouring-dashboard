import { globSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import nextConfig from "../../next.config.ts";
import { apiPageOf } from "../../lib/access/pages.ts";

// No API route answers without checking who calls (user, 25-Dec-26). A route is checked by the gate (proxy.ts, auth.ts authorized)
// when its address belongs to a page (apiPageOf); every other one, and every one with a second address in next.config.ts
// rewrites (the gate sees only that second address), must check its caller in its own file.
const GUARD = /\b(auth|asker|jobAuthorized|authorized|callerAllowed|tableRefusal|transporterByToken|verify|withWorkerAuth|requireEditor|require(?:Admin|Writer|Developer)Api|requireApiKey|requireJobSecret)\(/;
const PUBLIC: Record<string, string> = {
  "/api/auth/[...nextauth]": "the sign-in itself",
  "/api/health": "says only that the app is up",
  "/api/tender-desk/health": "runs SELECT 1",
  "/api/tender-desk/webhook/ai-relevance": "open by the user's word of 18-Dec-26: the relevance agent sends no credential",
};
const routes = globSync("app/api/**/route.ts").map((f) => ({ path: `/${f.replaceAll("\\", "/").replace(/^app\/|\/route\.ts$/g, "")}`, code: readFileSync(f, "utf8").replace(/^import .*$/gm, "") }));

describe("API routes", async () => {
  const rewrites = (await nextConfig.rewrites!()) as { source: string; destination: string }[];
  // ":job(a|b)" in the source names the only values it takes
  const second = rewrites.map((r) => new RegExp(`^${r.destination.replace(/:\w+/g, () => r.source.match(/:\w+(\(.+\))/)?.[1] ?? "[^/]+")}$`));

  it("finds the routes", () => expect(routes.length).toBeGreaterThan(100));
  it("each check their caller, or are checked by the gate", () => {
    const open = routes.filter((r) => !(r.path in PUBLIC) && (apiPageOf(r.path) === undefined || second.some((x) => x.test(r.path))) && !GUARD.test(r.code));
    expect(open.map((r) => r.path)).toEqual([]);
  });
  it("cannot step round the gate with a file extension", () => {
    const matcher = JSON.parse(readFileSync("proxy.ts", "utf8").match(/matcher: \[(".*")\]/)![1]) as string;
    const gated = (p: string) => new RegExp(`^${matcher}$`).test(p);
    for (const p of ["/api/tender-desk/executive-tenders/1.js", "/api/x/1.txt", "/enquiry/docket/1.png", "/kgp/cards/pdf", "/"]) expect(gated(p), p).toBe(true);
    for (const p of ["/_next/static/a.js", "/brand/lpi-mark.png", "/favicon.ico"]) expect(gated(p), p).toBe(false);
  });
});

import { beforeEach, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => vi.fn());
vi.mock("@/auth", () => ({ auth }));
vi.mock("@/lib/cached", () => ({ clubData: vi.fn() }));
vi.mock("@/lib/plant-request", () => ({ plantOf: vi.fn() }));

import { GET } from "../../app/[plant]/club-run/inbox/speak/route";
import { MD_EMAIL } from "../../lib/khg/md";

const status = async () => (await GET(new Request("http://localhost/kgp/club-run/inbox/speak?order=X"), { params: Promise.resolve({ plant: "kgp" }) })).status;

beforeEach(() => vi.stubEnv("ELEVENLABS_API_KEY", ""));

it("Read aloud answers the MD only, not other admins or developers", async () => {
  for (const role of ["admin", "developer", "director", "viewer"]) {
    auth.mockResolvedValue({ user: { email: "someone@example.com", role } });
    expect(await status()).toBe(403);
  }
  auth.mockResolvedValue(null);
  expect(await status()).toBe(403);
  auth.mockResolvedValue({ user: { email: MD_EMAIL, role: "director" } });
  expect(await status()).toBe(503); // past the check; stops at the missing key
});

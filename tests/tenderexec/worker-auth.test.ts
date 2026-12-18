import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const { workerAuthorized } = await import("@/lib/tenderexec/worker-auth");

const post = (headers: Record<string, string>, body: unknown = {}) =>
  new Request("http://x/api/tender-desk/webhook/automation", { method: "POST", headers, body: JSON.stringify(body) });

describe("worker webhook auth", () => {
  afterEach(() => vi.unstubAllEnvs());
  it("takes a known client id or key, refuses anything else", async () => {
    vi.stubEnv("TENDER_AUTOMATION_PARSING_CLIENT_ID", "cid-1");
    vi.stubEnv("EXTERNAL_API_KEY", "key-1");
    vi.stubEnv("JOB_SECRET", "");
    expect(await workerAuthorized(post({}, { client_id: "cid-1" }))).toBe(true);
    expect(await workerAuthorized(post({}, { data: { client_id: "cid-1" } }))).toBe(true);
    expect(await workerAuthorized(post({ "x-client-id": "cid-1" }))).toBe(true);
    expect(await workerAuthorized(post({ "X-Webhook-Client-Id": "cid-1" }))).toBe(true); // what the workers send
    expect(await workerAuthorized(post({ "X-Webhook-Client-Id": "bad" }))).toBe(false);
    expect(await workerAuthorized(post({ authorization: "Bearer key-1" }))).toBe(true);
    expect(await workerAuthorized(post({}, { client_id: "bad" }))).toBe(false);
    expect(await workerAuthorized(post({ authorization: "Bearer " }))).toBe(false);
    expect(await workerAuthorized(post({}))).toBe(false);
  });
  it("leaves the body readable for the handler", async () => {
    vi.stubEnv("EXTERNAL_API_KEY", "key-1");
    const req = post({ "x-api-key": "key-1" }, { id: "e1" });
    await workerAuthorized(req);
    expect(await req.json()).toEqual({ id: "e1" });
  });
});

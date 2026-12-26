import { createHash } from "node:crypto";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { grantsOf } from "../../lib/access/pages";
import { appOf, pkceOk, redirectAllowed, sign, signedOut, tokenResponse, verify } from "../../lib/mcp/oauth";
import { ACCESS, handleRpc, mayUse, READER_ARGS, toolsFor } from "../../lib/mcp/server";

const ADMIN = { role: "admin" };

beforeAll(() => {
  process.env.AUTH_SECRET = "test-secret";
});

describe("oauth tokens", () => {
  it("a token verifies only as its own kind, unchanged and before it expires", () => {
    const now = Date.now();
    const code = sign("code", "u1", { cc: "abc", ru: "http://localhost/cb", cid: "c1" }, now);
    expect(verify(code, "code", now)).toMatchObject({ sub: "u1", cc: "abc", ru: "http://localhost/cb", cid: "c1" });
    expect(verify(code, "access", now)).toBeNull();
    expect(verify(code, "code", now + 61_000)).toBeNull();

    const [body, sig] = sign("access", "u1", {}, now).split(".");
    const forged = Buffer.from(JSON.stringify({ k: "access", sub: "admin", exp: 9e9 })).toString("base64url");
    expect(verify(`${forged}.${sig}`, "access", now)).toBeNull();
    expect(verify(body, "access", now)).toBeNull();
    expect(verify(null, "access", now)).toBeNull();
  });
  it("PKCE matches only the verifier the challenge was made from", () => {
    const challenge = createHash("sha256").update("verifier").digest("base64url");
    expect(pkceOk("verifier", challenge)).toBe(true);
    expect(pkceOk("other", challenge)).toBe(false);
  });
  it.each([
    ["https://claude.ai/api/mcp/auth_callback", true],
    ["http://localhost:6274/oauth/callback", true],
    ["https://chatgpt.com/connector_platform_oauth_redirect", true],
    ["https://chatgpt.com/connector/oauth/cb_9f3A-x", true],
    ["https://chatgpt.com/connector/oauth/", false],
    ["https://chatgpt.com/connector/oauth/a/b", false],
    ["https://chatgpt.com/connector/oauth/../../evil", false],
    ["https://chatgpt.com/other", false],
    ["https://chatgpt.com.evil.com/connector_platform_oauth_redirect", false],
    ["https://chatgpt.com@evil.com/connector_platform_oauth_redirect", false],
    ["https://chatgpt.com:8443/connector_platform_oauth_redirect", false],
    ["http://chatgpt.com/connector_platform_oauth_redirect", false],
    ["https://claude.ai.evil.com/api/mcp/auth_callback", false],
    ["https://evil.com/cb", false],
    ["http://evil.com/cb", false],
    ["not a url", false],
  ])("redirect %s allowed: %s", (uri, ok) => expect(redirectAllowed(uri)).toBe(ok));
  it("names the app behind a callback, and keeps it and the day of consent across refreshes", () => {
    expect(appOf("https://chatgpt.com/connector/oauth/cb1")).toBe("ChatGPT");
    expect(appOf("https://claude.ai/api/mcp/auth_callback")).toBe("Claude");
    expect(appOf("http://localhost:6274/oauth/callback")).toBe("Claude");
    const first = tokenResponse("u1", "ChatGPT", 1000);
    const refresh = verify(first.refresh_token, "refresh")!;
    const next = tokenResponse(refresh.sub, refresh.app, refresh.at);
    expect(verify(next.access_token, "access")).toMatchObject({ sub: "u1", app: "ChatGPT", at: 1000 });
    expect(verify(tokenResponse("u1").access_token, "access")!.at).toBeGreaterThan(1000);
  });
  it("Sign out everywhere closes a connection allowed before it, also after a refresh; one allowed after it stays", () => {
    const out = new Date(5_000_000);
    const claims = (at?: number, exp = 9e9) => ({ k: "access" as const, sub: "u1", exp, at });
    expect(signedOut(claims(4000), out)).toBe(true);
    expect(signedOut(claims(6000), out)).toBe(false);
    expect(signedOut(claims(4000), null)).toBe(false);
    // a token from before `at` was kept: counted from its own issue (expiry less the hour it lives)
    expect(signedOut(claims(undefined, 4000 + 3600), out)).toBe(true);
    expect(signedOut(claims(undefined, 6000 + 3600), out)).toBe(false);
  });
});

describe("mcp server", () => {
  const row = { id: 7, code: "CR-B-04", topic: "feed", rule: "r", summary: null, details: { on_fail: "skip" }, givenOn: new Date("2026-11-23"), newRuleId: null, deletedAt: null };
  const fakeDb = (changed: number, old: object | null = { ...row, id: 3, topic: "old topic", rule: "old wording" }) => {
    const mdRules = {
      create: vi.fn(async () => row),
      updateMany: vi.fn(async () => ({ count: changed })),
      findMany: vi.fn(async () => [row]),
      findFirst: vi.fn(async () => old),
    };
    const setting = { findMany: vi.fn(async () => [{ value: { scope: "s" } }]) };
    const kgpLot = {
      findMany: vi.fn(async () => [{ lotNo: "PL-001" }]),
      count: vi.fn(async () => 25),
      updateMany: vi.fn(async () => ({ count: changed })),
      findUnique: vi.fn(async () => (changed ? { lotNo: "PL-001", runOrder: 2 } : null)),
      update: vi.fn(async () => ({})),
    };
    const clubChange = { createMany: vi.fn(async () => ({ count: 1 })) };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return { mdRules, setting, kgpLot, clubChange, $transaction: (fn: (tx: unknown) => unknown) => fn({ mdRules, kgpLot, clubChange }) } as any;
  };
  const call = (db: unknown, name: string, args: object) =>
    handleRpc({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }, db as never, ADMIN) as Promise<{
      result: { isError?: boolean; content: { text: string }[] };
    }>;

  it("initialize answers with the asked version; a notification gets no reply", async () => {
    const res = await handleRpc({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } }, fakeDb(1), ADMIN);
    expect(res).toMatchObject({ id: 1, result: { protocolVersion: "2025-06-18", capabilities: { tools: {} } } });
    expect(await handleRpc({ jsonrpc: "2.0", method: "notifications/initialized" }, fakeDb(1), ADMIN)).toBeNull();
  });
  it("tools/list gives each tool a JSON schema", async () => {
    const res = (await handleRpc({ jsonrpc: "2.0", id: 2, method: "tools/list" }, fakeDb(1), ADMIN)) as { result: { tools: { name: string; inputSchema: { type: string } }[] } };
    expect(res.result.tools.map((t) => t.name)).toEqual(["list_rules", "create_rule", "update_rule", "delete_rule", "save_summary", "update_club_lot", "approve_lot", "unapprove_lot", "update_club_order", "list_card_rules", "change_card_rule", "set_machine_run_order", "set_order_decision", "set_machine_orders", "list_data", "read_data", "club_overview", "club_lot", "club_orders", "club_delivery_plan", "club_timeline", "club_new_orders", "list_card_versions", "production_card", "labour_card", "drum_requirement_card", "drum_assembly_card", "legal_mirror", "legal_sync", "meeting_sync", "generate_cards"]);
    expect(res.result.tools.every((t) => t.inputSchema.type === "object")).toBe(true);
  });
  it("list_rules hides replaced rules unless asked", async () => {
    const db = fakeDb(1);
    const res = await call(db, "list_rules", {});
    expect(JSON.parse(res.result.content[0].text)).toEqual({
      rulesets: [{ scope: "s" }],
      rules: [
        { id: 7, code: "CR-B-04", topic: "feed", rule: "r", summary: null, details: { on_fail: "skip" }, given_on: "2026-11-23", status: "in force", replaced_by: null },
      ],
    });
    expect(db.mdRules.findMany.mock.calls[0][0].where).toEqual({ newRuleId: null, deletedAt: null });
  });
  it("update_rule copies what it is not given from the old rule and marks the old one; a rule not in force is an error", async () => {
    const db = fakeDb(1);
    const ok = await call(db, "update_rule", { id: 3, rule: "new wording" });
    expect(ok.result.isError).toBeUndefined();
    expect(db.mdRules.create.mock.calls[0][0].data).toMatchObject({ code: "CR-B-04", topic: "old topic", rule: "new wording" });
    expect(db.mdRules.updateMany).toHaveBeenCalledWith({ where: { id: 3, newRuleId: null, deletedAt: null }, data: { newRuleId: 7 } });

    const gone = fakeDb(1, null);
    expect((await call(gone, "update_rule", { id: 3, rule: "x" })).result.isError).toBe(true);
    expect(gone.mdRules.create).not.toHaveBeenCalled();
    expect((await call(fakeDb(0), "update_rule", { id: 3, rule: "x" })).result.isError).toBe(true);
  });
  it("delete_rule only marks a rule in force as deleted", async () => {
    const db = fakeDb(1);
    expect(JSON.parse((await call(db, "delete_rule", { id: 3 })).result.content[0].text)).toEqual({ id: 3, status: "deleted" });
    expect(db.mdRules.updateMany.mock.calls[0][0]).toMatchObject({ where: { id: 3, newRuleId: null, deletedAt: null }, data: { deletedAt: expect.any(Date) } });
    expect((await call(fakeDb(0), "delete_rule", { id: 3 })).result.isError).toBe(true);
  });
  it("read_data reads a listed table by known columns only", async () => {
    const db = fakeDb(1);
    const ok = await call(db, "read_data", { table: "club_lots", where: { approvedByMd: true }, order_by: "runOrder", limit: 5 });
    expect(JSON.parse(ok.result.content[0].text)).toEqual({ table: "club_lots", total: 25, offset: 0, rows: [{ lotNo: "PL-001" }] });
    expect(db.kgpLot.findMany).toHaveBeenCalledWith({ where: { approvedByMd: true }, orderBy: { runOrder: "asc" }, take: 5, skip: 0 });

    expect((await call(db, "read_data", { table: "club_lots", where: { password: "x" } })).result.isError).toBe(true);
    expect((await call(db, "read_data", { table: "users" })).result.isError).toBe(true);
    expect((await call(db, "read_data", { table: "club_lots", where: { lotNo: { contains: "P" } } })).result.isError).toBe(true);
    expect(db.kgpLot.findMany).toHaveBeenCalledTimes(1);
  });
  it("update_club_lot writes only the fields given; an unknown lot, no fields or a calculated field is an error", async () => {
    const db = fakeDb(1);
    const ok = await call(db, "update_club_lot", { lot_no: "PL-001", run_order: 2, remarks: "check drums" });
    expect(JSON.parse(ok.result.content[0].text)).toEqual({ lotNo: "PL-001", runOrder: 2 });
    expect(db.kgpLot.update.mock.calls[0][0]).toEqual({ where: { lotNo: "PL-001" }, data: { runOrder: 2, remarks: "check drums" } });
    // Only what changed is logged: run order was already 2.
    expect(db.clubChange.createMany.mock.calls[0][0].data).toEqual([{ by: "MCP", tbl: "lot", key: "PL-001", field: "remarks", oldValue: null, newValue: "check drums" }]);

    expect((await call(fakeDb(0), "update_club_lot", { lot_no: "PL-999", status: "x" })).result.isError).toBe(true);
    const none = fakeDb(1);
    expect((await call(none, "update_club_lot", { lot_no: "PL-001" })).result.isError).toBe(true);
    expect((await call(none, "update_club_lot", { lot_no: "PL-001", balance_km: 3 })).result.isError).toBe(true);
    expect(none.kgpLot.update).not.toHaveBeenCalled();
  });
  it("update_club_lot cannot approve: approving is only approve_lot", async () => {
    const db = fakeDb(1);
    expect((await call(db, "update_club_lot", { lot_no: "PL-001", approved_by_md: true })).result.isError).toBe(true);
    expect(db.kgpLot.update).not.toHaveBeenCalled();
  });
  it("approve_lot and unapprove_lot set the approval and status, logged with the admin's email", async () => {
    const as = (db: unknown, name: string, args: object) =>
      handleRpc({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }, db as never, ADMIN, "MCP md@x.in") as Promise<{ result: { isError?: boolean } }>;
    const db = fakeDb(1);
    expect((await as(db, "approve_lot", { lot_no: "PL-001" })).result.isError).toBeUndefined();
    expect(db.kgpLot.update.mock.calls[0][0]).toEqual({ where: { lotNo: "PL-001" }, data: { approvedByMd: true, status: "Approved" } });
    expect(db.clubChange.createMany.mock.calls[0][0].data.every((c: { by: string }) => c.by === "MCP md@x.in")).toBe(true);

    await as(db, "unapprove_lot", { lot_no: "PL-001" });
    expect(db.kgpLot.update.mock.calls[1][0].data).toEqual({ approvedByMd: false, status: "Draft", sentToPlant: false });

    expect((await as(fakeDb(0), "approve_lot", { lot_no: "PL-999" })).result.isError).toBe(true);
    const closed = fakeDb(1);
    closed.kgpLot.findUnique.mockResolvedValue({ lotNo: "PL-001", status: "Closed" });
    expect((await as(closed, "approve_lot", { lot_no: "PL-001" })).result.isError).toBe(true);
    expect(closed.kgpLot.update).not.toHaveBeenCalled();
  });
  it("bad arguments are a tool error and nothing is written", async () => {
    const db = fakeDb(1);
    const res = await call(db, "create_rule", { topic: "", rule: "x" });
    expect(res.result.isError).toBe(true);
    expect(db.mdRules.create).not.toHaveBeenCalled();
  });
});

// Access follows the person (user, 26-Dec-26): the pages given on /dev/access, read or write, decide the tools.
describe("tool access", () => {
  const CLUB_READS = ["list_rules", "club_overview", "club_lot", "club_orders", "club_delivery_plan", "club_timeline", "club_new_orders"];
  const CARD_READS = ["list_card_rules", "list_card_versions", "production_card", "labour_card", "drum_requirement_card", "drum_assembly_card"];
  const all = Object.keys(ACCESS);
  const fakeDb = () => {
    const kgpLot = { findUnique: vi.fn(async () => ({ lotNo: "PL-001" })), update: vi.fn(async () => ({})), findMany: vi.fn(async () => []), count: vi.fn(async () => 0) };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return { kgpLot, $transaction: (fn: (tx: unknown) => unknown) => fn({ kgpLot }) } as any;
  };
  const list = async (user: object | null) =>
    ((await handleRpc({ jsonrpc: "2.0", id: 1, method: "tools/list" }, fakeDb(), user)) as { result: { tools: { name: string }[] } }).result.tools.map((t) => t.name);
  const call = (db: unknown, user: object | null, name: string, args: object = {}) =>
    handleRpc({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }, db as never, user) as Promise<{
      result?: { isError?: boolean; content: { text: string }[] };
      error?: { code: number };
    }>;

  it("a full-access role has every tool, pages or not", async () => {
    for (const role of ["admin", "developer"]) expect(await list({ role }), role).toEqual(all);
    expect(all).toHaveLength(31);
  });
  it("a reader of a page gets that page's read tools and nothing else", async () => {
    expect(await list({ role: "viewer", pages: { "/club-run": "read" } })).toEqual(CLUB_READS);
    expect(await list({ role: "viewer", pages: { "/cards": "read" } })).toEqual(CARD_READS);
    expect((await list({ role: "director", pages: { "/club-run": "read", "/cards": "read", "/dist": "write" } })).sort()).toEqual([...CLUB_READS, ...CARD_READS].sort());
  });
  it("write on Cards adds Regenerate (generate_cards), as on the cards page; not for a view-only login", async () => {
    expect(await list({ role: "planner", pages: { "/cards": "write" } })).toEqual([...CARD_READS, "generate_cards"]);
    expect(await list({ role: "cards", pages: { "/cards": "write" } })).toEqual(CARD_READS);
  });
  it("write on Club & Run does not give the MD's decisions: the app's own actions keep them to the MD", async () => {
    const planner = { role: "planner", pages: { "/club-run": "write" } } as const;
    expect(await list(planner)).toEqual(CLUB_READS);
    for (const tool of ["approve_lot", "unapprove_lot", "update_club_lot", "update_club_order", "create_rule", "update_rule", "delete_rule", "change_card_rule", "set_machine_run_order", "read_data", "list_data", "legal_sync", "meeting_sync"])
      expect(mayUse(planner, tool), tool).toBe(false);
  });
  it("no pages, no login, or a page other than these: no tool", async () => {
    expect(await list({ role: "viewer", pages: {} })).toEqual([]);
    expect(await list({ role: "viewer" })).toEqual([]);
    expect(await list(null)).toEqual([]);
    expect(await list({ role: "hr", pages: { "/hr": "write", "/enquiry": "write" } })).toEqual([]);
    expect(toolsFor(undefined)).toEqual([]);
  });
  it("a person kept to his own dockets gets no tool, whatever pages are saved for him", () => {
    const rows = [{ page: "/club-run", write: true }, { page: "/cards", write: true }];
    expect(toolsFor({ role: "user", pages: grantsOf("laserentry.two@gmail.com", rows) })).toEqual([]);
    expect(toolsFor({ role: "user", pages: grantsOf("someone@example.com", rows) }).sort()).toEqual([...CLUB_READS, ...CARD_READS, "generate_cards"].sort());
  });
  it("a tool that is not the caller's is refused before it runs; the same call works for the MD", async () => {
    const reader = { role: "viewer", pages: { "/club-run": "read" } };
    const db = fakeDb();
    const no = await call(db, reader, "approve_lot", { lot_no: "PL-001" });
    expect(no.result?.isError).toBe(true);
    expect(no.result?.content[0].text).toContain("may not use approve_lot");
    expect(db.kgpLot.findUnique).not.toHaveBeenCalled();
    expect(db.kgpLot.update).not.toHaveBeenCalled();
    expect((await call(fakeDb(), null, "club_overview")).result?.isError).toBe(true);
    expect((await call(fakeDb(), ADMIN, "approve_lot", { lot_no: "PL-001" })).result?.content[0].text).not.toContain("may not use");
  });
  it("a page reader reads the rules in force, as the page shows them; their history stays with the MD's rights", async () => {
    const rulesDb = () => ({ mdRules: { findMany: vi.fn(async () => []) }, setting: { findMany: vi.fn(async () => []) } });
    const reader = rulesDb();
    await call(reader, { role: "viewer", pages: { "/club-run": "read" } }, "list_rules", { include_replaced: true, include_deleted: true });
    expect(reader.mdRules.findMany.mock.calls[0]).toEqual([{ where: { newRuleId: null, deletedAt: null }, orderBy: [{ code: "asc" }, { id: "asc" }] }]);
    const md = rulesDb();
    await call(md, ADMIN, "list_rules", { include_replaced: true, include_deleted: true });
    expect(md.mdRules.findMany.mock.calls[0]).toEqual([{ where: {}, orderBy: [{ code: "asc" }, { id: "asc" }] }]);
    expect(READER_ARGS).toEqual({ list_rules: { include_replaced: false, include_deleted: false }, list_card_rules: { history: 0 } });
  });
  it("a name that is not a tool is unknown to everyone, also names every object has", async () => {
    for (const name of ["nope", "constructor", "__proto__", "toString"]) {
      expect(mayUse(ADMIN, name), name).toBe(false);
      expect((await call(fakeDb(), ADMIN, name)).error?.code, name).toBe(-32602);
    }
  });
});

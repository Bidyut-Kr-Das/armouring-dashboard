// The assistant reads a table only for someone who may open a page showing it (the same check as /api/tables).
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ user: null as { role: string; pages: Record<string, "read" | "write"> } | null }));
vi.mock("@/auth", () => ({ auth: async () => (state.user ? { user: state.user } : null) }));
vi.mock("@/lib/dashboard/data", () => ({ getTableEnv: async () => ({ since: new Date(0), client: { $queryRaw: async () => [{ n: 0 }] } }) }));

const { listAppTables, readAppTable } = await import("../../lib/assistant/app-tables.ts");
const role = async () => state.user?.role ?? null;
const names = async () => (await listAppTables(role)).map((t) => t.name);

describe("assistant: tables follow page access", () => {
  beforeEach(() => void (state.user = { role: "viewer", pages: { "/dist": "read" } }));

  it("hides and refuses contacts and quotations without their pages", async () => {
    expect(await names()).not.toContain("master-contacts");
    expect(await names()).not.toContain("tq-quotations");
    for (const name of ["master-contacts", "tq-quotations"]) expect(await readAppTable(role, { name })).toEqual({ error: "Not allowed to read this table" });
  });
  it("gives each with its page, and everything to a developer", async () => {
    state.user!.pages = { "/contacts": "read" };
    expect(await names()).toEqual(["master-contacts"]);
    expect(await readAppTable(role, { name: "master-contacts", limit: 25 })).toMatchObject({ table: "master-contacts" });
    state.user!.pages = { "/quotation": "read" };
    expect(await names()).toContain("tq-quotations");
    state.user = { role: "developer", pages: {} };
    expect(await names()).toEqual(expect.arrayContaining(["master-contacts", "tq-quotations"]));
  });
});

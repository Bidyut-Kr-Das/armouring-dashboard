import { beforeEach, describe, expect, it, vi } from "vitest";
import { VIEW_ONLY, viewOnly } from "../../lib/access/roles.ts";
import { rightsOf } from "../../lib/factory/rights.ts";

// The view-only logins (Puja, 14-Dec-26: "cards", "capgoods") are signed in, but every write outside their desk must refuse them.
// Tests cannot resolve "@/": each "@/..." import of the code under test is mocked here, the helper by its real file.

const state = vi.hoisted(() => ({
  user: null as null | { id: string; email: string; name: string; role: string; factoryRights: string[] | null; pages?: Record<string, "read" | "write"> },
  created: [] as unknown[],
}));
const as = (role: string | null) => {
  state.user = role === null ? null : { id: `u-${role}`, email: `${role}@example.test`, name: role, role, factoryRights: null };
};

vi.mock("server-only", () => ({}));
vi.mock("@/auth", () => ({ auth: async () => (state.user ? { user: state.user } : null) }));
vi.mock("@/lib/access/editor", () => import("../../lib/access/editor.ts"));
vi.mock("@/lib/access/roles", () => import("../../lib/access/roles.ts"));
// price-move actions: redirect() ends the action, as in Next.
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${decodeURIComponent(url)}`);
  },
}));
vi.mock("@/lib/cached", () => ({ changed: () => {} }));
vi.mock("@/lib/club/load", () => ({ plantToday: () => "2026-12-14" }));
vi.mock("@/lib/tender/price-move", () => ({}));
// assistant feedback: the asker is read from the session; the report is recorded, not stored.
vi.mock("@/lib/assistant/ask", () => ({ asker: async () => (state.user ? { id: state.user.id, role: state.user.role, machine: null } : null) }));
vi.mock("@/lib/assistant/questions", () => ({ roleOf: (r: string) => r }));
vi.mock("@/lib/db", () => ({
  db: {
    feedback: {
      create: async (a: unknown) => {
        state.created.push(a);
        return { id: state.created.length };
      },
    },
  },
}));
// factory photo upload: the store's token step just asks onBeforeGenerateToken.
vi.mock("@vercel/blob/client", () => ({
  handleUpload: async ({ onBeforeGenerateToken }: { onBeforeGenerateToken: (p: string) => Promise<unknown> }) => ({ token: await onBeforeGenerateToken("factory/kgp/material/a.jpg") }),
}));
vi.mock("@/lib/factory/photos", () => ({ parsePhotoPath: () => ({}), PHOTO_MAX_BYTES: 1, PHOTO_TYPES: ["image/jpeg"] }));

beforeEach(() => {
  as(null);
  state.created = [];
});

describe("viewOnly / editor helper", () => {
  it("knows the view-only roles only: cards and capgoods", () => {
    expect(viewOnly({ role: "cards" })).toBe(true);
    expect(viewOnly({ role: "capgoods" })).toBe(true);
    expect(VIEW_ONLY).toBe("View only: your login can view and download, not change anything.");
    for (const r of ["admin", "director", "viewer", "asset", null]) expect(viewOnly({ role: r }), String(r)).toBe(false);
    expect(viewOnly({ role: "admin" })).toBe(false);
    expect(viewOnly(null)).toBe(false);
  });

  it("editorRefusal: signed out, view only, anyone else", async () => {
    const { editorRefusal, SIGN_IN } = await import("../../lib/access/editor.ts");
    expect(editorRefusal(null)).toBe(SIGN_IN);
    expect(editorRefusal(undefined, "Sign in to add photos.")).toBe("Sign in to add photos.");
    expect(editorRefusal({ role: "cards" })).toBe(VIEW_ONLY);
    expect(editorRefusal({ role: "capgoods" })).toBe(VIEW_ONLY);
    expect(editorRefusal({ role: "admin" })).toBeNull();
    expect(editorRefusal({ role: "viewer" })).toBeNull();
  });

  it("requireEditor: the reason, or the session user", async () => {
    const { requireEditor, SIGN_IN } = await import("../../lib/access/editor.ts");
    expect(await requireEditor()).toBe(SIGN_IN);
    as("cards");
    expect(await requireEditor()).toBe(VIEW_ONLY);
    as("capgoods");
    expect(await requireEditor()).toBe(VIEW_ONLY);
    as("admin");
    expect(await requireEditor()).toMatchObject({ role: "admin", email: "admin@example.test" });
  });

  it("Factory rights: none for the cards login, even when ticked on its user", () => {
    expect(rightsOf({ role: "cards" })).toEqual([]);
    expect(rightsOf({ role: "cards", factoryRights: ["material", "steel"] })).toEqual([]);
    expect(rightsOf({ role: "capgoods", factoryRights: ["material"] })).toEqual([]);
    expect(rightsOf({ role: "admin" }).length).toBeGreaterThan(0);
  });
});

describe("write paths refuse the cards login", () => {
  it("price move: adding a quotation", async () => {
    const { addQuoteAction } = await import("../../app/quotation/price-move/actions.ts");
    as("cards");
    await expect(addQuoteAction(new FormData())).rejects.toThrow(VIEW_ONLY);
    as("capgoods");
    await expect(addQuoteAction(new FormData())).rejects.toThrow(VIEW_ONLY);
    // The admin gets past the guard to the form's own checks.
    as("admin");
    await expect(addQuoteAction(new FormData())).rejects.toThrow("Missing or invalid");
  });

  it("assistant feedback: a new report", async () => {
    const { POST } = await import("../../app/api/assistant/feedback/route.ts");
    const send = () => POST(new Request("http://x/api/assistant/feedback", { method: "POST", body: JSON.stringify({ kind: "bug", text: "The table is empty", path: "/" }) }));
    as("cards");
    const refused = await send();
    expect(refused.status).toBe(403);
    expect((await refused.json()).reply).toBe(VIEW_ONLY);
    expect(state.created).toHaveLength(0);
    as("admin");
    const ok = await send();
    expect(ok.status).toBe(200);
    expect(state.created).toHaveLength(1);
  });

  it("factory photo upload: the store token", async () => {
    const { POST } = await import("../../app/api/factory/photo-upload/route.ts");
    const send = () => POST(new Request("http://x/api/factory/photo-upload", { method: "POST", body: "{}" }));
    as("cards");
    const refused = await send();
    expect(refused.status).toBe(400);
    expect((await refused.json()).error).toBe(VIEW_ONLY);
    as("admin"); // no page grant: refused (audit 16-Dec-26)
    expect((await send()).status).toBe(400);
    state.user = { ...state.user!, pages: { "/factory/material": "write" } };
    expect((await send()).status).toBe(200);
  });
});

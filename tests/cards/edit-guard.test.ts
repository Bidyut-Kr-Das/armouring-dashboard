// The "cards" role views and downloads the Production Cards but changes nothing (user, 14-Dec-26): every card server
// action refuses it, and signed-out readers, through lib/cards/edit-guard.ts; an admin still gets through.
import { beforeEach, describe, expect, it, vi } from "vitest";

type User = { email?: string; name?: string; role: string } | null;
const who: { user: User } = { user: null };
const writes: string[] = [];

class Redirect extends Error {
  constructor(readonly url: string) {
    super(`redirect ${url}`);
  }
}

const fakeDb = {
  cardIssue: {
    findUnique: async () => ({ checks: {} }),
    updateMany: async () => (writes.push("cardIssue.updateMany"), { count: 1 }),
  },
  cardAccess: { findUnique: async () => null },
  pvaReason: { upsert: async () => writes.push("pvaReason.upsert") },
  pvaReopen: { create: async () => writes.push("pvaReopen.create") },
};

vi.mock("server-only", () => ({}));
vi.mock("@/auth", () => ({ auth: async () => (who.user ? { user: who.user } : null) }));
vi.mock("@/lib/cards/edit-guard", () => import("../../lib/cards/edit-guard.ts"));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Redirect(url);
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/cached", () => ({ changed: () => {} }));
vi.mock("@/lib/plant-request", () => ({ actionDb: async () => fakeDb, actionPlant: async () => "kgp" }));
vi.mock("@/lib/db", () => ({ db: fakeDb }));
vi.mock("@/lib/plants", () => ({ PLANTS: { kgp: { status: "live", sources: true } }, noSources: () => "No sources." }));
vi.mock("@/lib/cards/load", () => ({ buildCards: async () => writes.push("buildCards") }));
vi.mock("@/lib/cards/snapshot", () => ({ SFG_PICK_DAYS: 7 }));
vi.mock("@/lib/dhulagori/make-cards", () => ({ makePpCards: async () => (writes.push("makePpCards"), { issue: 1 }) }));
vi.mock("@/lib/drum-purchase/auto", () => ({ raiseAllAutoIndents: async () => {} }));
vi.mock("@/lib/access/usage-log", () => ({ logUsage: async () => {} }));
vi.mock("@/lib/cards/parts/access", async () => ({
  ...(await import("../../lib/cards/parts/access.ts")),
  accessRow: async () => null,
  setAccess: async () => (writes.push("setAccess"), { changed: true }),
}));
vi.mock("@/lib/cards/pva/logic", () => import("../../lib/cards/pva/logic.ts"));
vi.mock("@/lib/cards/pva/load", () => ({
  loadRange: async () => [{ rows: [] }],
  reopensFor: async () => [],
  rulesNow: async () => ({ reasons: ["Power cut"] }),
}));
vi.mock("@/lib/cards/rules", () => ({
  RulesError: class extends Error {},
  changeValue: () => ({}),
  setRunOrder: () => ({}),
  setOrderDecision: () => ({}),
  setMachineOrders: () => ({}),
  editRules: async () => (writes.push("editRules"), { version: 2 }),
}));

const { cardEditRefusal, cardEditUser, VIEW_ONLY_MESSAGE } = await import("../../lib/cards/edit-guard.ts");
const { confirmIssue, regenerateCards } = await import("../../app/[plant]/cards/actions.ts");
const { saveAccess } = await import("../../app/[plant]/cards/folder/actions.ts");
const { reopenEntry, saveReason } = await import("../../app/[plant]/cards/plan-actual/actions.ts");
const { editCard1Rules } = await import("../../app/[plant]/cards/rules/actions.ts");

const CARDS: User = { email: "viewer@laser.test", name: "Viewer", role: "cards" };
const ADMIN: User = { email: "admin@laser.test", name: "Admin", role: "admin" };

/** The redirect URL an action threw, or null when it returned. */
const redirected = async (run: () => Promise<unknown>) => {
  try {
    await run();
    return null;
  } catch (e) {
    if (e instanceof Redirect) return e.url;
    throw e;
  }
};

const rulesForm = () => {
  const f = new FormData();
  for (const [k, v] of Object.entries({ op: "value", path: "limits.horizonDays", value: "15", why: "test" })) f.set(k, v);
  return f;
};

beforeEach(() => {
  who.user = null;
  writes.length = 0;
});

describe("card edit guard", () => {
  it("refuses signed out and the view-only cards role, lets an admin and other roles through", async () => {
    expect(cardEditRefusal(null)).toMatch(/Sign in/);
    expect(cardEditRefusal({ role: "cards" })).toBe(VIEW_ONLY_MESSAGE);
    expect(cardEditRefusal({ role: "capgoods" })).toBe(VIEW_ONLY_MESSAGE); // the Capital goods view-only login too
    expect(VIEW_ONLY_MESSAGE).toBe("View only: your login can view and download, not change anything.");
    expect(cardEditRefusal({ role: "admin" })).toBeNull();
    expect(cardEditRefusal({ role: "viewer" })).toBeNull();
    who.user = CARDS;
    expect(await cardEditUser()).toBe(VIEW_ONLY_MESSAGE);
    who.user = ADMIN;
    expect(await cardEditUser()).toEqual(ADMIN);
    who.user = null;
    expect(await cardEditUser("Sign in first.")).toBe("Sign in first.");
  });
});

describe("the cards role changes nothing", () => {
  beforeEach(() => {
    who.user = CARDS;
  });

  it("regenerateCards refuses it", async () => {
    expect(await regenerateCards(null, {})).toBe(VIEW_ONLY_MESSAGE);
    expect(writes).toEqual([]);
  });

  it("confirmIssue refuses it", async () => {
    await expect(confirmIssue(1)).rejects.toThrow(VIEW_ONLY_MESSAGE);
    expect(writes).toEqual([]);
  });

  it("saveAccess, saveReason, reopenEntry and editCard1Rules refuse it", async () => {
    expect(await saveAccess({ email: "x@laser.test", name: "X", parts: ["*"], pvaMachines: [], note: "" })).toBe(VIEW_ONLY_MESSAGE);
    expect(await saveReason({ day: "2026-12-14", shift: "D", machine: "Extruder 22", prodOrder: "P1", stage: "Insulation", reason: "Power cut", remark: "" })).toBe(VIEW_ONLY_MESSAGE);
    expect(await reopenEntry({ day: "2026-12-14", shift: "D", machine: "*", hours: 2, note: "" })).toBe(VIEW_ONLY_MESSAGE);
    expect(await redirected(() => editCard1Rules(rulesForm()))).toBe(`/kgp/cards/rules?err=${encodeURIComponent(VIEW_ONLY_MESSAGE)}`);
    expect(writes).toEqual([]);
  });
});

describe("the capgoods role changes no card either", () => {
  it("confirmIssue and saveReason refuse it", async () => {
    who.user = { email: "purchase3@laser.test", name: "Purchase", role: "capgoods" };
    await expect(confirmIssue(1)).rejects.toThrow(VIEW_ONLY_MESSAGE);
    expect(await saveReason({ day: "2026-12-14", shift: "D", machine: "Extruder 22", prodOrder: "P1", stage: "Insulation", reason: "Power cut", remark: "" })).toBe(VIEW_ONLY_MESSAGE);
    expect(writes).toEqual([]);
  });
});

describe("signed out", () => {
  it("confirmIssue now needs a sign-in; regenerateCards keeps its message", async () => {
    await expect(confirmIssue(1)).rejects.toThrow("Sign in to confirm the issue.");
    expect(await regenerateCards(null, {})).toBe("Sign in to make a new version of the cards.");
    expect(writes).toEqual([]);
  });
});

describe("an admin is not refused", () => {
  beforeEach(() => {
    who.user = ADMIN;
  });

  it("regenerateCards makes the version", async () => {
    expect(await redirected(() => regenerateCards(null, {}))).toBe("/kgp/cards/production");
    expect(writes).toEqual(["buildCards"]);
  });

  it("confirmIssue confirms", async () => {
    await confirmIssue(1);
    expect(writes).toEqual(["cardIssue.updateMany"]);
  });

  it("saveAccess, reopenEntry and editCard1Rules write", async () => {
    expect(await saveAccess({ email: "x@laser.test", name: "X", parts: ["*"], pvaMachines: [], note: "" })).toBeNull();
    expect(await reopenEntry({ day: "2026-12-14", shift: "D", machine: "*", hours: 2, note: "" })).toBeNull();
    expect(await redirected(() => editCard1Rules(rulesForm()))).toBe("/kgp/cards/rules?ok=2");
    expect(writes).toEqual(["setAccess", "pvaReopen.create", "editRules"]);
  });

  it("other signed-in roles keep their own stricter checks", async () => {
    who.user = { email: "v@laser.test", role: "viewer" };
    expect(await saveAccess({ email: "x@laser.test", name: "X", parts: ["*"], pvaMachines: [], note: "" })).toBe("Only the MD or the admin can change who sees the cards.");
    expect(await redirected(() => editCard1Rules(rulesForm()))).toBe(`/kgp/cards/rules?err=${encodeURIComponent("Only the MD can change the Card 1 rules.")}`);
    expect(writes).toEqual([]);
  });
});

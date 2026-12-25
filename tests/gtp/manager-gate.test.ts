import { describe, it, expect, vi, beforeEach } from "vitest";

// Guardrail (Deepak, 23-Dec-26): the party's copy of an AUTO GTP only after the GTP Manager released that very draft.
let rows: { status: string; run_id: string | null }[] = [];
vi.mock("../../lib/db.ts", () => ({ db: { $queryRaw: async () => rows, $executeRawUnsafe: async () => 0 } }));
const { managerBlock } = await import("../../lib/gtp/generate-for-record.ts");

describe("GTP Manager guardrail on the party's copy", () => {
  beforeEach(() => { rows = []; });
  it("blocks when the Manager has not checked it", async () => {
    expect(await managerBlock("r1", "run1")).toMatch(/not checked/);
  });
  it("blocks when questions are open or it was sent back", async () => {
    rows = [{ status: "OPEN", run_id: "run1" }];
    expect(await managerBlock("r1", "run1")).toMatch(/questions open/);
    rows = [{ status: "SENT BACK", run_id: "run1" }];
    expect(await managerBlock("r1", "run1")).toMatch(/sent back/);
  });
  it("blocks when the draft changed after release", async () => {
    rows = [{ status: "RELEASED", run_id: "old" }];
    expect(await managerBlock("r1", "run1")).toMatch(/changed/);
  });
  it("lets a released draft through", async () => {
    rows = [{ status: "RELEASED", run_id: "run1" }];
    expect(await managerBlock("r1", "run1")).toBeNull();
  });
});

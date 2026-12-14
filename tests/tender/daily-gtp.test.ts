// The GTP step of the tender daily job (lib/tender/sync/daily.ts): it runs last and on its own, so whatever it does,
// the job's other steps have run and the job's result is theirs. Every step is a fake: no source is called.
import { beforeEach, describe, expect, it, vi } from "vitest";

const { gtp, step } = vi.hoisted(() => {
  const gtp = { runGtpSync: vi.fn(), calls: [] as string[] };
  const step = (name: string, value: unknown) => async () => {
    gtp.calls.push(name);
    return value;
  };
  return { gtp, step };
});
vi.mock("../../lib/tender/sql.ts", () => ({ prismaDb: () => ({ query: async () => ({ rows: [] }) }) }));
vi.mock("../../lib/tender/sync/smartsheet.ts", () => ({ syncSmartsheet: step("smartsheet", { tender: { inserted: 1, updated: 2, skipped: 0, failed: 0 }, enquiry: {} }) }));
vi.mock("../../lib/tender/allocation.ts", () => ({ allocateTenders: step("allocate", { assignees: [], byCategory: {}, totalUpdated: 0, totalMatched: 0 }) }));
vi.mock("../../lib/tender/sync/gsheets.ts", () => ({ runGsheetsSync: step("gsheets", { failed: [] }) }));
vi.mock("../../lib/tender/sync/supply-history.ts", () => ({ runSupplyHistorySync: step("supply", {}) }));
vi.mock("../../lib/tender/sync/logistics.ts", () => ({ runLogisticsSync: step("logistics", { failed: [], tables: 1 }) }));
vi.mock("../../lib/tender/costing/recost.ts", () => ({ recostUnsent: step("recost", { checked: 0, revised: [], failed: [] }) }));
vi.mock("../../lib/gtp/auto/sources.ts", () => ({ fetchGtpAttachments: async () => [] }));
vi.mock("../../lib/gtp/sync.ts", () => ({ runGtpSync: gtp.runGtpSync }));

import { runTenderDaily } from "../../lib/tender/sync/daily.ts";

const OTHER_STEPS = ["smartsheet", "allocate", "gsheets", "supply", "logistics", "recost"];
const others = (r: Awaited<ReturnType<typeof runTenderDaily>>) => [r.success, r.error, r.refresh.status, r.allocate.status, r.sheets?.status, r.supply?.status, r.logistics?.status, r.recost?.status];

describe("tender daily job: the GTP step", () => {
  beforeEach(() => {
    gtp.calls.length = 0;
    gtp.runGtpSync.mockReset();
  });

  it("runs after every other step and reports on its own", async () => {
    gtp.runGtpSync.mockImplementation(async () => {
      gtp.calls.push("gtp");
      return { status: "ok", created: 1, updated: 0, realGtps: 2 };
    });
    const r = await runTenderDaily({} as never);
    expect(gtp.calls).toEqual([...OTHER_STEPS, "gtp"]);
    expect(r.gtp).toEqual({ status: "ok", created: 1, updated: 0, realGtps: 2 });
    expect(others(r)).toEqual([true, undefined, "ok", "ok", "ok", "ok", "ok", "ok"]);
  });

  it("failing (GTP tables not migrated, Smartsheet down) changes nothing else: every step ran and the job still succeeds", async () => {
    for (const outcome of [() => Promise.reject(new Error('relation "gtp_docket" does not exist')), async () => ({ status: "partial", reason: "Smartsheet 500" })]) {
      gtp.calls.length = 0;
      gtp.runGtpSync.mockImplementation(outcome);
      const r = await runTenderDaily({} as never);
      expect(gtp.calls).toEqual(OTHER_STEPS);
      expect(others(r)).toEqual([true, undefined, "ok", "ok", "ok", "ok", "ok", "ok"]);
      expect(r.gtp?.status).not.toBe("ok");
      expect(r.gtp?.reason).toBeTruthy();
    }
    // and the next run is not locked out by the failed one
    gtp.runGtpSync.mockResolvedValue({ status: "ok" });
    expect((await runTenderDaily({} as never)).error).toBeUndefined();
  });

  it("follows a smartsheet-only run (the office task runs the steps one by one), not a dry run or another single step", async () => {
    await runTenderDaily({} as never, { dryRun: true });
    for (const only of ["gsheets", "supply", "logistics"] as const) await runTenderDaily({} as never, { only });
    expect(gtp.runGtpSync).not.toHaveBeenCalled();
    gtp.runGtpSync.mockRejectedValue(new Error("no table"));
    const r = await runTenderDaily({} as never, { only: "smartsheet" });
    expect(gtp.runGtpSync).toHaveBeenCalledTimes(1);
    expect([r.success, r.refresh.status, r.gtp?.status]).toEqual([true, "ok", "failed"]); // its failure is not the smartsheet step's
  });
});

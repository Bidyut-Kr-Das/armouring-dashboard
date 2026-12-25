// laser-tender lib/allocationReminder.test.ts, without the sending: the same dockets, the same texts.
import { describe, expect, it } from "vitest";
import { toWhatsAppNumber } from "../../lib/tender/allocation-reminder";

it("phone number normalisation", () => {
  expect(toWhatsAppNumber("+91 98765-43210")).toBe("919876543210");
  expect(toWhatsAppNumber("123")).toBeNull();
  expect(toWhatsAppNumber(null)).toBeNull();
});

describe("follow-up call-back time", () => {
  it("reads the judge's India date and hour, 10 am when no hour is given", async () => {
    const { callBackTime } = await import("../../lib/tender/followup.ts");
    expect(callBackTime("2026-12-28 15")?.toISOString()).toBe("2026-12-28T09:30:00.000Z");
    expect(callBackTime("2026-12-28")?.toISOString()).toBe("2026-12-28T04:30:00.000Z");
    expect(callBackTime(null)).toBeNull();
    expect(callBackTime("monday")).toBeNull();
    expect(callBackTime("2026-13-01 10")).toBeNull();
  });
});

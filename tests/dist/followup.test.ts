// Phase P1 (guide sections 5, 6, 9): a contact is logged, the stage moves one step, the owner is set, and every write
// is in dist_change with old and new value (acceptance check 4).
import { describe, expect, it } from "vitest";
import { mayFollow } from "../../lib/dist/followup.ts";
import { reminderOn } from "../../lib/dist/reminder.ts";

describe("logging a contact", () => {
  it("only the MD, the bill's owner or its project's HOD may update a bill – and only with the follow-up right", () => {
    const bill = { ownerUserId: "u1", hodUserId: "u2" };
    expect(mayFollow({ id: "u1", md: false, follow: true }, bill)).toBe(true);
    expect(mayFollow({ id: "u2", md: false, follow: true }, bill)).toBe(true);
    expect(mayFollow({ id: "u3", md: false, follow: true }, bill)).toBe(false);
    expect(mayFollow({ id: "u1", md: false, follow: false }, bill)).toBe(false); // accounts and audit change nothing
    expect(mayFollow({ id: "u3", md: true, follow: false }, bill)).toBe(true);
  });
});

describe("daily reminder", () => {
  it("is off unless the setting says enabled: true", () => {
    for (const v of [undefined, null, {}, { enabled: "true" }, { enabled: false }, "on"]) expect(reminderOn(v)).toBe(false);
    expect(reminderOn({ enabled: true })).toBe(true);
  });
});

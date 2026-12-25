// The GTP copy's off switch (lib/gtp/copy.ts).
import { describe, expect, it } from "vitest";
import { copyDisabled } from "../../lib/gtp/copy.ts";

describe("gtp copy", () => {
  it("is refused once gtp_copy_disabled is set", () => {
    expect([null, undefined, "", "false", "null"].map(copyDisabled)).toEqual([false, false, false, false, false]);
    expect(["true", '"2026-12-20"', "1"].map(copyDisabled)).toEqual([true, true, true]);
  });
});

// The GTP writes (lib/gtp/desk.ts). The document builder and the AI run
// are fakes: nothing here reaches Smartsheet, Google, n8n or Anthropic. Made-up rows only.
import { describe, expect, it } from "vitest";
import { mayViewGtp, mayWriteGtp, type GtpUser } from "../../lib/gtp/desk.ts";

const viewer: GtpUser = { email: "viewer@example.com", role: "viewer" };
const tech: GtpUser = { email: "tech@example.com", role: "technical" };
const asset: GtpUser = { email: "cars@example.com", role: "asset" };

describe("who may do what with a GTP", () => {
  it("any signed-in user reads (not the asset desk); writing needs the edit.gtp right", () => {
    expect([null, viewer, tech, asset, { email: "a@example.com", role: "admin" }, { email: "c@example.com", role: "costing" }].map((u) => [mayViewGtp(u), mayWriteGtp(u)])).toEqual([
      [false, false], [true, false], [true, true], [false, false], [true, true], [true, true],
    ]);
  });
});

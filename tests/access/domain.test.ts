import { describe, expect, it } from "vitest";
import { allowedDomains, domainAllowed } from "../../lib/access/domain.ts";

describe("account domains", () => {
  it("defaults to the company domain and reads a comma list", () => {
    expect(allowedDomains("")).toEqual(["laserpowerinfra.com"]);
    expect(allowedDomains(" A.com, b.com ,")).toEqual(["a.com", "b.com"]);
  });

  it("accepts only an exact domain", () => {
    const d = ["laserpowerinfra.com"];
    expect(domainAllowed("Puja@LaserPowerInfra.com", d)).toBe(true);
    expect(domainAllowed("x@gmail.com", d)).toBe(false);
    expect(domainAllowed("x@evil-laserpowerinfra.com", d)).toBe(false);
    expect(domainAllowed("x@laserpowerinfra.com.evil.io", d)).toBe(false);
    expect(domainAllowed(null, d)).toBe(false);
  });
});

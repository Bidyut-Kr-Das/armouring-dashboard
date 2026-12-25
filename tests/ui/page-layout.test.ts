import { globSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// The page layout rule (AGENTS.md "Page layout", user 25-Dec-26): pages use the shared parts of components/ui, never their own.
// Left out: the shared parts, the ported KHG apps with their own look, printed cards, and the transporters' phone page.
const files = globSync("{app,components}/**/*.tsx")
  .map((f) => f.replaceAll("\\", "/"))
  .filter((f) => !/^components\/(ui|khg)\/|\/cards\/production\/|^app\/transporter\//.test(f))
  .map((f) => ({ f, s: readFileSync(f, "utf8") }));
const using = (bad: RegExp) => files.flatMap(({ f, s }) => (s.match(bad) ?? []).map((m) => `${f}: ${m.slice(0, 160)}`));

describe("page layout rule", () => {
  it("reads the pages", () => expect(files.length).toBeGreaterThan(100));
  it("has one Badge, StatCard and Accordion component", () => expect(using(/(?:function|const) (?:Badge|ToneBadge|Pill|Stat|Stats|StatCard|Accordion)\b.*/g)).toEqual([]));
  it("has no hand-made badge", () => expect(using(/<span[^>]*className="(?=[^"]*\brounded)(?=[^"]*\bpx-)(?=[^"]*\bbg-(?:\w+-(?:soft|tint|bg|surface)|hover|ground|sunken)\b)(?=[^"]*\btext-(?:xs|caption|label)\b)[^"]*"/g)).toEqual([]));
  it("has no hand-made toggle badge", () => expect(using(/aria-(?:pressed|current|checked)=[^<]{0,400}?\brounded-full\b|\brounded-full\b[^"`]*"?[^"`]*\bborder-accent bg-accent-soft\b|\brounded-full\b[^`<]*"border-accent bg-accent-soft\b/g)).toEqual([]));
  it("has no hand-made grid of number cards", () => expect(using(/<(?:div|section)[^>]*className="[^"]*\bgrid\b[^"]*"[^>]*>\s*<Stat\b/g)).toEqual([]));
  it("has no page with the old wide frame", () => expect(using(/<main[^>]*\bspace-y-[5-9]\b[^>]*>/g)).toEqual([]));
});

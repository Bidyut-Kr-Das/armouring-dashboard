import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DocText } from "../../components/khg/doc-text.tsx";
import { GPT_PROMPTS, kickoff, layoutBrief } from "../../lib/khg-unit/handover-docs.ts";

describe("MD's handover documents in Cable mfg unit new", () => {
  it("shows every document as text, its tables as lines (no data table), links that open", () => {
    for (const d of [layoutBrief, kickoff, ...GPT_PROMPTS]) {
      const html = renderToStaticMarkup(createElement(DocText, { text: d.text }));
      expect(html.length).toBeGreaterThan(500);
      expect(html).not.toContain("<table");
    }
    expect(GPT_PROMPTS).toHaveLength(5);
    const brief = renderToStaticMarkup(createElement(DocText, { text: "| A | B |\n|---|---|\n| x | **y** |\nSee https://example.com/a" }));
    expect(brief).toContain("<li><span>x</span><span> · <span class=\"text-ink-2\">B: </span><b>y</b></span></li>");
    expect(brief).toContain('href="https://example.com/a"');
  });
});

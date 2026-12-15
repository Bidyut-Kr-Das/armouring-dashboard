// The Shed A, B, C layout discussion app (components/khg/apps/shed-layout-discussion): its links, headings, the options
// strip steps, and the typed-in content against the figures the page itself states. No network, no sheet.
import { describe, expect, it } from "vitest";
import {
  AGENDA, DECIDED, HEAD, NAV, OPTIONS, PENDING, PLAN, QUESTIONS, SHEDS, SOURCES,
  keyStep, linkOf, questionHead, scrollStep, sectionId, machineRows, waitingRows, keyed, type Inline,
} from "../../../lib/khg/apps/shed-layout-discussion.ts";

const allInline: Inline[] = [
  ...PLAN.sent.items.flatMap((x) => x.text),
  ...DECIDED.items.flatMap((x) => x.text),
  ...SHEDS.flatMap((s) => [...(s.alert ?? []), ...s.cards.flatMap((c) => c.points.flat())]),
  ...OPTIONS.alert,
  ...OPTIONS.items.flatMap((o) => o.points.flat()),
  ...AGENDA.cards.flatMap((c) => c.points.flat()),
];
const hrefs = [...NAV.map((n) => n.href), ...SOURCES.items.map((s) => s.href), ...allInline.flatMap((p) => (typeof p !== "string" && "href" in p ? [p.href] : []))];

describe("links", () => {
  it("a section link stays on the page, under the page's own id prefix", () => {
    expect(linkOf("#plan")).toEqual({ kind: "anchor", href: "#sld-plan" });
    expect(sectionId("sources")).toBe("sld-sources");
  });
  it("the full layout app opens the dashboard page, never claude.ai", () => {
    expect(linkOf("https://claude.ai/artifact/1mb5V5thnPzoi7C4sVqS4E")).toEqual({ kind: "page", href: "/kgp/khg-unit/shed-layout" });
  });
  it("a claude.ai app with no dashboard page is text only", () => {
    expect(linkOf("https://claude.ai/artifact/6br2RYL6UXdRNby7YJfquw")).toEqual({ kind: "none" });
  });
  it("mail threads, sheets and docs are kept as stored", () => {
    const u = "https://mail.google.com/mail/?authuser=deepak@laserpowerinfra.com#all/thread-f:1865258224685402409";
    expect(linkOf(u)).toEqual({ kind: "external", href: u });
  });
  it("no link of the page goes to claude.ai, and every section link has its section", () => {
    const ids = new Set(["plan", ...SHEDS.map((s) => s.id), "options", "decided", "questions", "agenda", "pending", "sources"].map(sectionId));
    for (const h of hrefs) {
      const to = linkOf(h);
      if (to.kind !== "none") expect(to.href, h).not.toContain("claude.ai");
      if (to.kind === "anchor") expect(ids.has(to.href.slice(1)), h).toBe(true);
    }
    expect(hrefs.filter((h) => linkOf(h).kind === "page")).toHaveLength(2); // nav + the options alert
    expect(hrefs.filter((h) => linkOf(h).kind === "none")).toHaveLength(2); // rough layout rev 2: option 5 + sources
  });
});

describe("headings and labels", () => {
  it("numbers the questions from 1", () => {
    expect(questionHead(0, "CCV route")).toBe("Q1 · CCV route");
    expect(questionHead(9, QUESTIONS.items[9].topic)).toBe("Q10 · Gautam's layout");
  });
  it("the two lists are keyed rows for the shared table, in the source's order, nothing lost", () => {
    expect(machineRows()).toHaveLength(PLAN.machines.rows.length);
    expect(machineRows()[0]).toEqual({ no: "1", block: "Aluminium rod store, at the rod gate", size: "12 x 5", bay: "A–C" });
    expect(machineRows().map((r) => [r.no, r.block, r.size, r.bay])).toEqual(PLAN.machines.rows);
    expect(waitingRows().map((r) => [r.who, r.what, r.asked, r.status])).toEqual(PENDING.rows);
    expect(waitingRows()[5]).toMatchObject({ who: "Praveen", status: "Received 10-Dec" });
    expect(keyed(["a", "b"], [["x"]])).toEqual([{ a: "x", b: "" }]);
  });
});

describe("options strip", () => {
  it("moves one card and its 14 px gap", () => {
    expect(scrollStep(760, 1)).toBe(774);
    expect(scrollStep(366.6, -1)).toBeCloseTo(-380.6);
  });
  it("only the left and right arrow keys move it", () => {
    expect(keyStep("ArrowRight")).toBe(1);
    expect(keyStep("ArrowLeft")).toBe(-1);
    expect(keyStep("ArrowDown")).toBe(0);
    expect(keyStep("a")).toBe(0);
  });
});

describe("content as typed in the source", () => {
  it("the header figures agree with the lists below them", () => {
    const kpi = (label: string) => HEAD.kpis.find((k) => k.label.startsWith(label))!.value;
    expect(kpi("Questions for Deepak ji")).toBe(String(QUESTIONS.items.length));
    expect(kpi("Layout options")).toBe(String(OPTIONS.items.filter((o) => o.drawing).length));
    expect(OPTIONS.items).toHaveLength(7); // six drawn options and the drum transfer card
    expect(OPTIONS.items.filter((o) => o.now).map((o) => o.title)).toEqual(["6. 11-Dec basis, not yet drawn"]);
  });
  it("the machine list has blocks 1 to 23, four cells a row", () => {
    expect(PLAN.machines.head).toHaveLength(4);
    expect(PLAN.machines.rows.every((r) => r.length === 4)).toBe(true);
    const nos = PLAN.machines.rows.flatMap((r) => r[0].split(", ").map(Number));
    expect(nos).toEqual(Array.from({ length: 23 }, (_, i) => i + 1));
  });
  it("waiting on others: nine rows of four cells", () => {
    expect(PENDING.rows).toHaveLength(9);
    expect(PENDING.rows.every((r) => r.length === PENDING.head.length)).toBe(true);
  });
  it("every option drawing is Shed C to scale, text elements carry text fields", () => {
    for (const o of OPTIONS.items.filter((x) => x.drawing)) {
      const d = o.drawing!;
      expect(d.viewBox).toBe("-9 -7 124 82");
      expect(d.shapes[0]).toEqual({ el: "rect", cls: "o-bd", a: { x: "0", y: "0", width: "105.72", height: "65.264" } });
      expect(d.shapes.every((s) => (s.el === "text") === (s.text !== undefined))).toBe(true);
    }
    expect(PLAN.drawing.viewBox).toBe("-4 -6 222 92");
    expect(PLAN.drawing.shapes.filter((s) => s.el === "path")).toHaveLength(1);
  });
  it("pictures are served from the app's own folder with their real size", () => {
    expect(PLAN.r8.img).toMatchObject({ src: "/khg/shed-layout-discussion/utkarsh-r8.webp", width: 2000, height: 1414 });
    expect(PLAN.praveen.img).toMatchObject({ src: "/khg/shed-layout-discussion/praveen-ccv.webp", width: 1600, height: 917 });
  });
  it("no markup and no embedded picture is left in the text", () => {
    const strings = JSON.stringify([HEAD, NAV, PLAN, SHEDS, OPTIONS, DECIDED, QUESTIONS, AGENDA, PENDING, SOURCES]);
    expect(strings).not.toMatch(/<\/?[a-z]/i);
    expect(strings).not.toContain("base64");
    expect(strings).not.toMatch(/&(amp|lt|gt|quot|#\d+);/);
  });
});

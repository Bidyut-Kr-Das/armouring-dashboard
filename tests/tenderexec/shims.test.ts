import { describe, expect, it } from "vitest";
import { format, parse } from "@/lib/tenderexec/date-fmt";
import { parseDate } from "@/lib/tenderexec/parse-date";

const ref = new Date(2026, 11, 18);
describe("date-fmt (date-fns stand-in)", () => {
  it("formats", () => {
    const d = new Date(2026, 10, 4, 18, 5);
    expect(format(d, "dd-MM-yyyy HH:mm")).toBe("04-11-2026 18:05");
    expect(format(d, "do MMM yyyy")).toBe("4th Nov 2026");
    expect(format(new Date(2026, 0, 22), "do MMM yyyy")).toBe("22nd Jan 2026");
  });
  it("parses strictly", () => {
    expect(parse("04-Nov-2026 06:00 PM", "d-MMM-yyyy hh:mm a", ref).getTime()).toBe(new Date(2026, 10, 4, 18, 0).getTime());
    expect(parse("12/1/2026-12:30 am", "d/M/yyyy-hh:mm a", ref).getTime()).toBe(new Date(2026, 0, 12, 0, 30).getTime());
    expect(parse("4 November 2026", "d MMM yyyy", ref).getTime()).toBeNaN();
    expect(parse("4 November 2026", "d MMMM yyyy", ref).getTime()).toBe(new Date(2026, 10, 4).getTime());
    expect(parse("31/2/2026", "d/M/yyyy", ref).getTime()).toBeNaN();
    expect(parse("2026-11-04T10:00:00+05:30", "yyyy-MM-dd'T'HH:mm:ssXXX", ref).toISOString()).toBe("2026-11-04T04:30:00.000Z");
    expect(parse("5/3/26", "d/M/yy", ref).getFullYear()).toBe(2026);
  });
  it("parseDate keeps its behaviour", () => {
    expect(parseDate("04-Nov-2026 06:00 PM")?.getTime()).toBe(new Date(2026, 10, 4, 18, 0).getTime());
    expect(parseDate("5/3/26")?.toISOString()).toBe(new Date(Date.UTC(2026, 2, 5) - 19800000).toISOString());
  });
});

import pLimit from "@/lib/tenderexec/p-limit";
describe("p-limit stand-in", () => {
  it("caps concurrency and keeps results", async () => {
    const limit = pLimit(2);
    let now = 0, peak = 0;
    const out = await Promise.all([1, 2, 3, 4, 5].map((i) => limit(async () => { now++; peak = Math.max(peak, now); await new Promise((r) => setTimeout(r, 5)); now--; return i * 2; })));
    expect(out).toEqual([2, 4, 6, 8, 10]);
    expect(peak).toBe(2);
  });
});

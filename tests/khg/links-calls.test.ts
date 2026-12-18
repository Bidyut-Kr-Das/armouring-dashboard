// Vendor call list – "Save result" (docs/khg-apps-rules.md rule L9): one row in CALLLIST 'Call Log', never a duplicate.
// The fake sheet only: nothing here touches a live sheet.
import { withAppend } from "./fake-sheet.ts";
import { describe, expect, it } from "vitest";
import { records } from "../../lib/khg/live.ts";
import { ALREADY_TODAY, NO_DATE, NO_NAME, NO_RESULT, NO_TEXT, NOT_ON_LIST, calledBy, dmy, inputRefusal, planCallResult, type CallSave } from "../../lib/khg/links-calls.ts";
import { runWriteSet, STALE, type SheetIO, type WriteOp } from "../../lib/khg/write.ts";

const LOG_HEAD = ["Date & time", "Tab", "Key", "What changed", "Old", "New"];
const CALL_HEAD = ["Logged at (IST)", "Call ID", "Company", "RFQ", "Phone called", "Result", "Promised / call-back date", "What the vendor said", "Called by", "Copied to master"];
const DUE_HEAD = ["Call ID", "RFQ", "Our mail subject", "Company", "Contact person", "Phone"];
const DUE = [
  DUE_HEAD,
  ["t-1", "EOT cranes", "Enquiry", "Alpha Cranes", "Mr A", "98300 11111 / 08045812345"],
  ["t-2", "Spooler", "Enquiry", "Beta Spoolers", "", "07942531234"],
  ["t-3", "Spooler", "Enquiry", "Gamma Works", "", "033 2222 3333; +91 98300 22222"],
];
const OLD = ["14-Dec-2026 11:20", "t-1", "Alpha Cranes", "EOT cranes", "98300 11111", "Not reachable", "", "", "Avirup (a@laserpowerinfra.com)", "Yes"];

function fake(init: Record<string, string[][]>, failOn?: (sheet: string, tab: string) => boolean) {
  const data: Record<string, string[][]> = JSON.parse(JSON.stringify({ "CAPGOODS/Dashboard – Change Log": [LOG_HEAD], "CALLLIST/Calls Due": DUE, "CALLLIST/Call Log": [CALL_HEAD, OLD], ...init }));
  const io: SheetIO = withAppend({
    read: async (sheet, tab) => JSON.parse(JSON.stringify(data[`${sheet}/${tab}`] ?? [])),
    write: async (sheet, tab, row, cells) => {
      if (failOn?.(sheet, tab)) throw new Error("boom");
      const t = (data[`${sheet}/${tab}`] ??= []);
      while (t.length <= row) t.push([]);
      for (const c of cells) {
        while (t[row].length <= c.col) t[row].push("");
        t[row][c.col] = c.value;
      }
    },
  });
  return { io, data };
}
const USER = "puja.agarwal@laserpowerinfra.com";
const AT = new Date("2026-12-15T08:35:10Z"); // 14:05 IST
const LATER = new Date("2026-12-15T08:36:00Z"); // 14:06 IST
const save = (o: Partial<CallSave> = {}): CallSave => ({ id: "t-1", co: "Alpha Cranes", rfq: "EOT cranes", result: "Not reachable", date: "", said: "", who: "Puja", ...o });
/** What the server action does: a fresh read, the planner, the engine. */
async function press(f: ReturnType<typeof fake>, s: CallSave, actionId: string, now = AT) {
  const tab = (t: string) => records({ tab: t, rows: copy(f.data[`CALLLIST/${t}`]) });
  const ops = planCallResult(s, { due: tab("Calls Due"), log: tab("Call Log") }, USER, now);
  if (typeof ops === "string") return { ok: false as const, reason: "refused" as const, message: ops };
  return runWriteSet(f.io, { actionId, user: USER, ops, now });
}
const copy = (rows: string[][]) => JSON.parse(JSON.stringify(rows)) as string[][];
const log = (f: ReturnType<typeof fake>) => f.data["CALLLIST/Call Log"];

describe("Vendor call list – Save result (L9)", () => {
  it("writes one Call Log row with the app's own text, by header; 'Copied to master' stays empty; nothing else is written", async () => {
    const f = fake({});
    const r = await press(f, save({ result: "Will send quote", date: "2026-12-18", said: " Will mail the offer " }), "a1");
    expect(r).toMatchObject({ ok: true, already: false });
    expect(log(f)).toHaveLength(3);
    expect(log(f)[2]).toEqual(["15-Dec-2026 14:05", "t-1", "Alpha Cranes", "EOT cranes", "98300 11111", "Will send quote", "18-Dec-2026", "Will mail the offer", `Puja (${USER})`]);
    expect(log(f)[1]).toEqual(OLD);
    expect(f.data["CALLLIST/Calls Due"]).toEqual(DUE);
    // every cell is in the change log with the user and the action id
    expect(f.data["CAPGOODS/Dashboard – Change Log"].slice(1).every((l) => l[1] === "CALLLIST › Call Log" && l[3].includes(`[by ${USER}; action a1]`))).toBe(true);
  });

  it("is one append to CALLLIST 'Call Log' and no other op", () => {
    const ops = planCallResult(save(), { due: records({ tab: "Calls Due", rows: DUE }), log: [] }, USER, AT) as WriteOp[];
    expect(ops).toHaveLength(1);
    expect(ops[0]).toMatchObject({ kind: "append", sheet: "CALLLIST", tab: "Call Log", key: { header: "Call ID", value: "t-1" }, and: { "Logged at (IST)": "15-Dec-2026 14:05" } });
    expect((ops[0] as Extract<WriteOp, { kind: "append" }>).row["Copied to master"]).toBe("");
  });

  it("the same click twice writes nothing the second time (same action id), even a minute later", async () => {
    const f = fake({});
    await press(f, save(), "a1");
    expect(await press(f, save(), "a1", LATER)).toEqual({ ok: false, reason: "refused", message: ALREADY_TODAY });
    expect(log(f)).toHaveLength(3);
  });

  it("the same result for the same vendor is refused for the rest of the day, also just past the minute", async () => {
    const f = fake({});
    await press(f, save(), "a1", new Date("2026-12-15T08:35:50Z")); // 14:05:50
    expect(await press(f, save(), "a2", new Date("2026-12-15T08:36:05Z"))).toEqual({ ok: false, reason: "refused", message: ALREADY_TODAY }); // 14:06:05
    expect(await press(f, save(), "a3", new Date("2026-12-15T18:29:00Z"))).toMatchObject({ ok: false, message: ALREADY_TODAY }); // 23:59 IST
    expect(log(f)).toHaveLength(3);
  });

  it("a different result the same day saves; the same result the next day (IST) saves", async () => {
    const f = fake({});
    await press(f, save(), "a1");
    expect(await press(f, save({ result: "Will send quote", date: "2026-12-18" }), "a2", LATER)).toMatchObject({ ok: true, already: false });
    expect(await press(f, save(), "a3", new Date("2026-12-15T18:31:00Z"))).toMatchObject({ ok: true, already: false }); // 00:01 IST, 16-Dec
    expect(log(f).map((r) => r[0] + " " + r[5]).slice(2)).toEqual(["15-Dec-2026 14:05 Not reachable", "15-Dec-2026 14:06 Will send quote", "16-Dec-2026 00:01 Not reachable"]);
  });

  it("the same call saved again in the same minute under another action id writes nothing", async () => {
    const f = fake({});
    await press(f, save(), "a1");
    expect(await press(f, save({ result: "Wrong number" }), "a2")).toEqual({ ok: true, already: true, written: 0 });
    expect(log(f)).toHaveLength(3);
  });

  it("a second genuine call to the same vendor later the same day is a new row", async () => {
    const f = fake({});
    await press(f, save(), "a1");
    expect(await press(f, save({ result: "Call back later", date: "2026-12-16" }), "a2", LATER)).toMatchObject({ ok: true, already: false });
    expect(log(f)).toHaveLength(4);
    expect(log(f)[3].slice(0, 7)).toEqual(["15-Dec-2026 14:06", "t-1", "Alpha Cranes", "EOT cranes", "98300 11111", "Call back later", "16-Dec-2026"]);
  });

  it("two different vendors saved in the same minute both get their row", async () => {
    const f = fake({});
    await press(f, save(), "a1");
    expect(await press(f, save({ id: "t-3", co: "Gamma Works", rfq: "Spooler" }), "a2")).toMatchObject({ ok: true, already: false });
    expect(log(f)).toHaveLength(4);
    expect(log(f)[3].slice(0, 5)).toEqual(["15-Dec-2026 14:05", "t-3", "Gamma Works", "Spooler", "033 2222 3333 / +91 98300 22222"]);
  });

  it("IndiaMART call-forward numbers (080… / 079…) never reach 'Phone called'", async () => {
    const f = fake({});
    await press(f, save({ id: "t-2", co: "Beta Spoolers", rfq: "Spooler" }), "a1");
    expect(log(f)[2].slice(0, 6)).toEqual(["15-Dec-2026 14:05", "t-2", "Beta Spoolers", "Spooler", "", "Not reachable"]);
    await press(f, save(), "a2", LATER);
    expect(log(f)[3][4]).toBe("98300 11111");
  });

  it("company, RFQ and phone come from the sheet's row; a row that is not what the page showed, or gone, is refused", async () => {
    const f = fake({});
    expect(await press(f, save({ co: "Alpha Cranes Pvt Ltd" }), "a1")).toMatchObject({ ok: false, message: STALE });
    expect(await press(f, save({ id: "t-9" }), "a2")).toMatchObject({ ok: false, message: NOT_ON_LIST });
    expect(log(f)).toHaveLength(2);
  });

  it("the app's own checks: result, name, date, text", () => {
    const i = { result: "Not reachable", date: "", said: "", who: "Puja" };
    expect(inputRefusal(i)).toBeNull();
    expect(inputRefusal({ ...i, result: "Sent" })).toBe(NO_RESULT);
    expect(inputRefusal({ ...i, who: "  " })).toBe(NO_NAME);
    expect(inputRefusal({ ...i, result: "Will send quote" })).toBe(NO_DATE);
    expect(inputRefusal({ ...i, result: "Call back later", date: "2026-02-30" })).toBe(NO_DATE);
    expect(inputRefusal({ ...i, result: "Needs details" })).toBe(NO_TEXT);
    expect(inputRefusal({ ...i, result: "Quote already sent" })).toBe(NO_TEXT);
    expect(inputRefusal({ ...i, result: "Not their item" })).toBeNull(); // its text is optional
    expect(planCallResult(save({ who: "" }), { due: records({ tab: "Calls Due", rows: DUE }), log: [] }, USER, AT)).toBe(NO_NAME);
  });

  it("a date is written only for a result that asks for one; dates as dd-Mon-yyyy; Called by = typed name (e-mail)", async () => {
    const f = fake({});
    await press(f, save({ result: "Needs details", date: "2026-12-18", said: "Drum size?" }), "a1");
    expect(log(f)[2].slice(5, 8)).toEqual(["Needs details", "", "Drum size?"]);
    expect(dmy("2026-01-05")).toBe("05-Jan-2026");
    expect(dmy("5/1/2026")).toBe("");
    expect(calledBy(" Avirup ", USER)).toBe(`Avirup (${USER})`);
  });

  it("all or none: when the change log cannot be written the Call Log row is taken back", async () => {
    const f = fake({}, (_s, tab) => tab === "Dashboard – Change Log");
    expect(await press(f, save(), "a1")).toMatchObject({ ok: false, reason: "failed" });
    expect(log(f).slice(0, 2)).toEqual([CALL_HEAD, OLD]);
    expect((log(f)[2] ?? []).every((c) => c === "")).toBe(true);
  });
});

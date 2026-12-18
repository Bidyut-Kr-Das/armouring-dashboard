// Capital goods purchase – vendor sheet, plant / site editor and the Stop switch (docs/khg-apps-rules.md L4, L6, L10),
// run through the write engine on a fake sheet: never a live one.
import { withAppend } from "./fake-sheet.ts";
import { describe, expect, it } from "vitest";
import { answeredFollowUps } from "../../lib/khg/links-pending.ts";
import { ANSWERED, MD_ONLY_DROP, fromIso, siteSave as siteSave0, siteValue, switchSet, vendorNeedsMd, vendorSave as vendorSave0, type VendorFresh, type VendorInput, type VendorShown } from "../../lib/khg/links-vendor.ts";
import { runWriteSet, STALE, type SheetIO, type WriteOp } from "../../lib/khg/write.ts";

const LOG_HEAD = ["Date & time", "Tab", "Key", "What changed", "Old", "New"];
function fake(init: Record<string, string[][]>, failOn?: (sheet: string, tab: string, n: number) => boolean) {
  const data: Record<string, string[][]> = JSON.parse(JSON.stringify({ "CAPGOODS/Dashboard – Change Log": [LOG_HEAD], ...init }));
  let n = 0;
  const io: SheetIO = withAppend({
    read: async (sheet, tab) => JSON.parse(JSON.stringify(data[`${sheet}/${tab}`] ?? [])),
    write: async (sheet, tab, row, cells) => {
      if (failOn?.(sheet, tab, ++n)) throw new Error("boom");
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
const recs = (rows: string[][]) => rows.slice(1).filter((r) => r.some((c) => c.trim())).map((r) => Object.fromEntries(rows[0].map((h, i) => [h, r[i] ?? ""])));
const NOW = new Date("2026-12-15T08:35:00Z"); // 15-Dec-2026 14:05 IST
const USER = "puja.agarwal@laserpowerinfra.com";
const run = (io: SheetIO, ops: WriteOp[], actionId = "a1", user = USER) => runWriteSet(io, { actionId, user, ops, now: NOW });

const T1 = "19b1a2c3d4e5f601", T2 = "19b1a2c3d4e5f602";
const VHEAD = ["Gmail thread ID", "RFQ", "Company", "Our status", "Offer price (Rs, ex-GST)", "Next action", "Remarks", "Updated on", "Updated by", "Last reminder sent", "Delivery period", "Payment terms", "Item-wise prices (Rs each, ex-GST) – item | qty | rate ; ...", "Representative (name – mobile) – from quotations, reply mails, sheet"];
const VROWS = [VHEAD, [T1, "EOT Cranes (CCV building)", "Acme Cranes", "Query – our reply due", "", "", "asked span", "12-Dec-2026", "Purchase app", "12-Dec-2026 10:30", "", "", "", "Ravi – 98300 00000"]];
const PHEAD = ["ID", "Pending item", "Vendor", "RFQ", "Status", "Decision / note", "Updated on", "Subject", "Type", "Reminder mail draft", "WhatsApp draft", "Reminder send choice (MD)", "Draft decision (MD, from app)", "MD suggestion for redraft"];
const PROWS = [PHEAD, ["P01", "Reply to Acme on span", "Acme Cranes", "EOT Cranes (CCV building)", "Open", `thread ${T1}`, "", "", "Vendor asked us", "", "", "", "", ""], ["P02", "Reminder", "Other", "EOT Cranes (CCV building)", "Open", `thread ${T2}`, "", "", "No reply – reminder", "", "", "", "", ""]];
const shown = (x: Partial<VendorShown> = {}): VendorShown => ({ key: T1, st: "Query – our reply due", price: "", next: "", rem: "asked span", remind: "12-Dec-2026 10:30", del: "", pay: "", ...x });
const input = (x: Partial<VendorInput> = {}): VendorInput => ({ st: "Query – our reply due", price: "", next: "", rem: "asked span", remind: "2026-12-12", del: "", pay: "", ...x });
const none = () => [] as WriteOp[];
type VS = Parameters<typeof vendorSave0>[0];
/** The planner with the server's fresh vendor as the page showed it, for a writer who is not the MD, unless given. */
const vendorSave = (o: Omit<VS, "fresh" | "md"> & { fresh?: Partial<VendorFresh> | null; md?: boolean }) =>
  vendorSave0({ ...o, md: o.md ?? false, fresh: o.fresh === null ? undefined : { rfq: "EOT Cranes (CCV building)", name: "Acme Cranes", st: o.shown.st, ...o.fresh } });
const siteSave = (o: Omit<Parameters<typeof siteSave0>[0], "rfqs"> & { rfqs?: string[] }) => siteSave0({ rfqs: [], ...o });
const ops = (r: WriteOp[] | string) => {
  if (typeof r === "string") throw new Error(r);
  return r;
};

describe("vendor sheet – Save to sheet", () => {
  it("updates the row of the Gmail thread id with the source's cells: Updated on = the day, Updated by = Purchase app", async () => {
    const { io, data } = fake({ "CAPGOODS/App – RFQ Vendors": VROWS });
    const o = ops(vendorSave({ shown: shown(), input: input({ st: "Offer received", price: " 1250000 ", del: "8 weeks", pay: "30% advance" }), vendors: recs(VROWS), answered: none, now: NOW }));
    expect(await run(io, o)).toMatchObject({ ok: true, already: false });
    const r = data["CAPGOODS/App – RFQ Vendors"][1];
    expect(r.slice(0, 12)).toEqual([T1, "EOT Cranes (CCV building)", "Acme Cranes", "Offer received", "1250000", "", "asked span", "15-Dec-2026", "Purchase app", "12-Dec-2026 10:30", "8 weeks", "30% advance"]);
    expect(r[13]).toBe("Ravi – 98300 00000"); // not a cell of the form: untouched
    expect(data["CAPGOODS/App – RFQ Vendors"]).toHaveLength(2);
    expect(data["CAPGOODS/Dashboard – Change Log"].some((l) => l[2] === T1 && l[3].startsWith(`Our status [by ${USER}`) && l[4] === "Query – our reply due" && l[5] === "Offer received")).toBe(true);
  });
  it("adds the row only when the thread id is absent – and never twice", async () => {
    const { io, data } = fake({ "CAPGOODS/App – RFQ Vendors": VROWS });
    const mk = () => ops(vendorSave({ shown: shown({ key: T2, st: "Awaiting reply", rem: "", remind: "" }), fresh: { name: "Beta Hoists" }, input: input({ st: "Regret", rem: "not their item", remind: "2026-12-14" }), vendors: recs(VROWS), answered: none, now: NOW }));
    expect(await run(io, mk())).toMatchObject({ ok: true, already: false });
    expect(data["CAPGOODS/App – RFQ Vendors"][2]).toEqual([T2, "EOT Cranes (CCV building)", "Beta Hoists", "Regret", "", "", "not their item", "15-Dec-2026", "Purchase app", "14-Dec-2026"]);
    expect(await run(io, mk(), "a2")).toEqual({ ok: true, already: true, written: 0 }); // planned from the old read: still no second row
    expect(data["CAPGOODS/App – RFQ Vendors"]).toHaveLength(3);
  });
  it("nothing changed → nothing written; a mail without a thread id, an unknown status and a bad date are refused", () => {
    expect(vendorSave({ shown: shown(), input: input(), vendors: recs(VROWS), answered: none, now: NOW })).toEqual([]);
    expect(typeof vendorSave({ shown: shown({ key: "row12" }), input: input(), vendors: [], answered: none, now: NOW })).toBe("string");
    expect(typeof vendorSave({ shown: shown(), input: input({ st: "Made up" }), vendors: recs(VROWS), answered: none, now: NOW })).toBe("string");
    expect(typeof vendorSave({ shown: shown(), input: input({ remind: "14/12/26" }), vendors: recs(VROWS), answered: none, now: NOW })).toBe("string");
  });
  it("refuses when the row changed since the page loaded – in the plan and again at the write", async () => {
    const changed = [VHEAD, [...VROWS[1]]];
    changed[1][3] = "Regret";
    expect(vendorSave({ shown: shown(), fresh: { st: "Regret" }, input: input({ price: "5" }), vendors: recs(changed), answered: none, now: NOW })).toBe(STALE);
    expect(vendorSave({ shown: shown({ price: "900" }), input: input({ price: "5" }), vendors: [], answered: none, now: NOW })).toBe(STALE);
    const later = [VHEAD, [...VROWS[1]]];
    later[1][4] = "777"; // changed between the action's read and the write
    const { io, data } = fake({ "CAPGOODS/App – RFQ Vendors": later });
    expect(await run(io, ops(vendorSave({ shown: shown(), input: input({ price: "5" }), vendors: recs(VROWS), answered: none, now: NOW })))).toEqual({ ok: false, reason: "stale", message: STALE });
    expect(data["CAPGOODS/App – RFQ Vendors"]).toEqual(later);
  });
  it("a status the page derived (empty cell, or Answered shown for a reply-due row) is not taken as a change", () => {
    const blank = [VHEAD, [...VROWS[1]]];
    blank[1][3] = "";
    expect(typeof vendorSave({ shown: shown({ st: "Replied – no offer" }), input: input({ st: "Regret" }), vendors: recs(blank), answered: none, now: NOW })).toBe("object");
    expect(typeof vendorSave({ shown: shown({ st: ANSWERED }), input: input({ st: ANSWERED }), vendors: recs(VROWS), answered: none, now: NOW })).toBe("object");
  });
  it("L4: Answered – reply sent → the 'Vendor asked us' Pending row of the same thread goes to Sent in the same write-set", async () => {
    const { io, data } = fake({ "CAPGOODS/App – RFQ Vendors": VROWS, "CAPGOODS/App – Pending Items": PROWS });
    const o = ops(vendorSave({ shown: shown(), input: input({ st: ANSWERED }), vendors: recs(VROWS), answered: (th) => answeredFollowUps(th, recs(PROWS)), now: NOW }));
    expect(await run(io, o)).toMatchObject({ ok: true, already: false });
    expect(data["CAPGOODS/App – RFQ Vendors"][1][3]).toBe(ANSWERED);
    expect(data["CAPGOODS/App – Pending Items"][1][4]).toBe("Sent");
    expect(data["CAPGOODS/App – Pending Items"][2][4]).toBe("Open"); // another thread, another type
    // any other status: no follow-up
    expect(ops(vendorSave({ shown: shown(), input: input({ st: "Regret" }), vendors: recs(VROWS), answered: (th) => answeredFollowUps(th, recs(PROWS)), now: NOW })).every((x) => x.tab === "App – RFQ Vendors")).toBe(true);
  });
  it("L4 all or none: the Pending write fails → the vendor row is put back", async () => {
    const { io, data } = fake({ "CAPGOODS/App – RFQ Vendors": VROWS, "CAPGOODS/App – Pending Items": PROWS }, (_s, tab) => tab === "App – Pending Items");
    const o = ops(vendorSave({ shown: shown(), input: input({ st: ANSWERED }), vendors: recs(VROWS), answered: (th) => answeredFollowUps(th, recs(PROWS)), now: NOW }));
    expect(await run(io, o)).toMatchObject({ ok: false, reason: "failed" });
    expect(data["CAPGOODS/App – RFQ Vendors"]).toEqual(VROWS);
    expect(data["CAPGOODS/App – Pending Items"]).toEqual(PROWS);
  });
  it("the key must be a real Gmail thread id that the server's fresh read has – a crafted key adds no row", () => {
    for (const key of ["row12", "=HYPERLINK(1)", "P01", "19B1A2C3D4E5F601", "abc"]) expect(typeof vendorSave({ shown: shown({ key }), input: input({ price: "5" }), vendors: [], answered: none, now: NOW })).toBe("string");
    // a well-formed thread id that is in neither the Mail Log nor App – RFQ Vendors
    expect(typeof vendorSave({ shown: shown({ key: "ffffffffffffffff", st: "Awaiting reply", rem: "", remind: "" }), fresh: null, input: input({ st: "Regret" }), vendors: recs(VROWS), answered: none, now: NOW })).toBe("string");
  });
  it("RFQ and Company of a new row come from the server's fresh read, never from the browser", async () => {
    const { io, data } = fake({ "CAPGOODS/App – RFQ Vendors": VROWS });
    const browser = { key: T2, st: "Awaiting reply", price: "", next: "", rem: "", remind: "", del: "", pay: "", rfq: "Made-up RFQ", name: "Made-up company" };
    const o = ops(vendorSave({ shown: browser, fresh: { rfq: "Spooler DIN 500", name: "Beta Hoists" }, input: input({ st: "Regret", rem: "", remind: "" }), vendors: recs(VROWS), answered: none, now: NOW }));
    await run(io, o);
    expect(data["CAPGOODS/App – RFQ Vendors"][2].slice(0, 4)).toEqual([T2, "Spooler DIN 500", "Beta Hoists", "Regret"]);
    expect(JSON.stringify(data)).not.toContain("Made-up");
  });
  it("Our status: only a status of the app's list, or the one the fresh read shows; free text is refused", () => {
    for (const st of ["Made up", "=1+1", "offer received", ""]) expect(vendorSave({ shown: shown(), input: input({ st, price: "5" }), vendors: recs(VROWS), answered: none, now: NOW })).toBe("Not a status of the list.");
    // a status typed in the sheet that is not in the list stays allowed while it is the row's own
    const odd = [VHEAD, [...VROWS[1]]];
    odd[1][3] = "On hold (MD)";
    expect(typeof vendorSave({ shown: shown({ st: "On hold (MD)" }), input: input({ st: "On hold (MD)", price: "5" }), vendors: recs(odd), answered: none, now: NOW })).toBe("object");
    // the browser cannot claim a shown status the fresh read does not have
    expect(vendorSave({ shown: shown({ st: "Anything" }), fresh: { st: "Query – our reply due" }, input: input({ st: "Anything" }), vendors: recs(VROWS), answered: none, now: NOW })).toBe(STALE);
  });
  it("'Query dropped' – to it or away from it – is the MD's alone; other cells of a dropped row stay open to a writer", () => {
    expect(vendorNeedsMd("Query – our reply due", "Query dropped")).toBe(true);
    expect(vendorNeedsMd("Query dropped", "Regret")).toBe(true);
    expect(vendorNeedsMd("Query dropped", "Query dropped")).toBe(false);
    expect(vendorNeedsMd("Regret", "Offer received")).toBe(false);
    expect(vendorSave({ shown: shown(), input: input({ st: "Query dropped" }), vendors: recs(VROWS), answered: none, now: NOW })).toBe(MD_ONLY_DROP);
    expect(typeof vendorSave({ shown: shown(), md: true, input: input({ st: "Query dropped" }), vendors: recs(VROWS), answered: none, now: NOW })).toBe("object");
    const dropped = [VHEAD, [...VROWS[1]]];
    dropped[1][3] = "Query dropped";
    expect(vendorSave({ shown: shown({ st: "Query dropped" }), input: input({ st: "Regret" }), vendors: recs(dropped), answered: none, now: NOW })).toBe(MD_ONLY_DROP);
    // a browser that hides the dropped status to get past the action's MD check is caught by the fresh read
    expect(vendorSave({ shown: shown({ st: "Regret" }), fresh: { st: "Query dropped" }, input: input({ st: "Regret" }), vendors: recs(dropped), answered: none, now: NOW })).toBe(STALE);
    expect(typeof vendorSave({ shown: shown({ st: "Query dropped" }), input: input({ st: "Query dropped", price: "5" }), vendors: recs(dropped), answered: none, now: NOW })).toBe("object");
  });
  it("the date input ↔ the sheet's date", () => {
    expect(fromIso("2026-12-05")).toBe("05-Dec-2026");
    expect(fromIso("")).toBe("");
    expect(fromIso("2026-13-05")).toBe("");
  });
});

const SHEAD = ["Requirement (as shown in app)", "Plant / site", "Updated on", "Updated by"];
const SROWS = [SHEAD, ["EOT Cranes (CCV building)", "Kharagpur", "13-Dec-2026 10:00", "MD (app)"]];
describe("plant / site editor (L6)", () => {
  it("the saved text is the source's: choice, Other = typed text, choice – detail", () => {
    expect(siteValue("Kharagpur", "")).toBe("Kharagpur");
    expect(siteValue("Other", " Salt Lake office ")).toBe("Salt Lake office");
    expect(siteValue("GMD", "bay 2")).toBe("GMD – bay 2");
    expect(siteValue("", "x")).toBe("");
  });
  it("updates the requirement's one row by name: site, time, user", async () => {
    const { io, data } = fake({ "CAPGOODS/App – Requirement Site": SROWS });
    const o = ops(siteSave({ name: "EOT Cranes (CCV building)", site: "GMD", shown: "Kharagpur", sites: recs(SROWS), user: USER, now: NOW }));
    expect(await run(io, o)).toMatchObject({ ok: true, already: false });
    expect(data["CAPGOODS/App – Requirement Site"]).toEqual([SHEAD, ["EOT Cranes (CCV building)", "GMD", "15-Dec-2026 14:05", USER]]);
  });
  it("adds a row only when the requirement has none – never a second one", async () => {
    const { io, data } = fake({ "CAPGOODS/App – Requirement Site": SROWS });
    const mk = () => ops(siteSave({ name: "Spooler DIN 500", site: "Dhulagarh – Polypark (Kanduah)", shown: "", sites: recs(SROWS), user: USER, now: NOW }));
    await run(io, mk());
    expect(data["CAPGOODS/App – Requirement Site"][2]).toEqual(["Spooler DIN 500", "Dhulagarh – Polypark (Kanduah)", "15-Dec-2026 14:05", USER]);
    expect(await run(io, mk(), "a2")).toEqual({ ok: true, already: true, written: 0 });
    expect(data["CAPGOODS/App – Requirement Site"]).toHaveLength(3);
  });
  it("only a requirement the app has: the source's RFQs and items, and the RFQs of the fresh data – anything else adds no row", () => {
    for (const name of ["Made-up requirement", "=IMPORTRANGE(1)", "eot cranes (ccv building)"]) expect(siteSave({ name, site: "GMD", shown: "", sites: recs(SROWS), user: USER, now: NOW })).toBe("This is not a requirement of the app – reload.");
    expect(typeof siteSave({ name: "EOT cranes", site: "GMD", shown: "", sites: recs(SROWS), user: USER, now: NOW })).toBe("object"); // an item of the source's list
    expect(typeof siteSave({ name: "New RFQ of the data", site: "GMD", shown: "", sites: recs(SROWS), rfqs: ["New RFQ of the data"], user: USER, now: NOW })).toBe("object");
  });
  it("changed by someone else, no change, no name", () => {
    expect(siteSave({ name: "EOT Cranes (CCV building)", site: "GMD", shown: "", sites: recs(SROWS), user: USER, now: NOW })).toBe(STALE);
    expect(siteSave({ name: "Spooler DIN 500", site: "GMD", shown: "Kharagpur", sites: recs(SROWS), user: USER, now: NOW })).toBe(STALE);
    expect(siteSave({ name: "EOT Cranes (CCV building)", site: "Kharagpur", shown: "Kharagpur", sites: recs(SROWS), user: USER, now: NOW })).toEqual([]);
    expect(typeof siteSave({ name: " ", site: "GMD", shown: "", sites: [], user: USER, now: NOW })).toBe("string");
  });
});

const MD = "deepak@laserpowerinfra.com";
const CONTROL = [["Call list switch (only Deepak ji can change)", "Running"], ["Changed on", "10-Dec-2026 09:00"], ["Changed by", "Deepak ji (app)"], ["Trial: wait before calling", "2 days"]];
const AHEAD = ["Time (IST)", "Type", "Alert", "Source"];
describe("call list Stop switch (L10)", () => {
  it("Stop: Control switch, Changed on, Changed by + one App – Alerts row with old, new and user", async () => {
    const { io, data } = fake({ "CALLLIST/Control": CONTROL, "CAPGOODS/App – Alerts": [AHEAD, ["15-Dec-2026 14:05", "Call list", "9 AM refresh done", "n8n"]] });
    expect(await run(io, switchSet({ shown: "Running", user: MD, now: NOW }), "a1", MD)).toMatchObject({ ok: true, already: false });
    expect(data["CALLLIST/Control"]).toEqual([["Call list switch (only Deepak ji can change)", "Stopped"], ["Changed on", "15-Dec-2026 14:05"], ["Changed by", "Deepak ji (app)"], ["Trial: wait before calling", "2 days"]]);
    expect(data["CAPGOODS/App – Alerts"]).toHaveLength(3); // an alert of the same minute does not hide it
    expect(data["CAPGOODS/App – Alerts"][2]).toEqual(["15-Dec-2026 14:05", "Stop switch", `Call list job stopped by Deepak ji from the app. Switch: Running → Stopped, by ${MD}.`, "Main app"]);
  });
  it("Restart from Stopped; the same click twice writes once", async () => {
    const stopped = [[CONTROL[0][0], "Stopped"], ...CONTROL.slice(1)];
    const { io, data } = fake({ "CALLLIST/Control": stopped, "CAPGOODS/App – Alerts": [AHEAD] });
    await run(io, switchSet({ shown: "Stopped", user: MD, now: NOW }), "a1", MD);
    expect(data["CALLLIST/Control"][0][1]).toBe("Running");
    expect(data["CAPGOODS/App – Alerts"][1][2]).toContain("Call list job restarted by Deepak ji from the app. Switch: Stopped → Running");
    expect(await run(io, switchSet({ shown: "Stopped", user: MD, now: NOW }), "a1", MD)).toEqual({ ok: true, already: true, written: 0 });
    expect(data["CAPGOODS/App – Alerts"]).toHaveLength(2);
  });
  it("refused when the switch changed since the page loaded; a failed alert write puts the switch back", async () => {
    const a = fake({ "CALLLIST/Control": CONTROL, "CAPGOODS/App – Alerts": [AHEAD] });
    expect(await run(a.io, switchSet({ shown: "Stopped", user: MD, now: NOW }), "a1", MD)).toEqual({ ok: false, reason: "stale", message: STALE });
    const b = fake({ "CALLLIST/Control": CONTROL, "CAPGOODS/App – Alerts": [AHEAD] }, (_s, tab) => tab === "App – Alerts");
    expect(await run(b.io, switchSet({ shown: "Running", user: MD, now: NOW }), "a1", MD)).toMatchObject({ ok: false, reason: "failed" });
    expect(b.data["CALLLIST/Control"]).toEqual(CONTROL);
    expect(b.data["CAPGOODS/App – Alerts"]).toEqual([AHEAD]);
  });
});

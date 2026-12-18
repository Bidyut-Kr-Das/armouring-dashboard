// Capital goods purchase – Pending screen and MD Checklist writes with their link rules L1–L4
// (docs/khg-apps-rules.md section 5), run through the write engine on a fake sheet. Nothing here touches a real sheet.
import { withAppend } from "./fake-sheet.ts";
import { describe, expect, it } from "vitest";
import { answeredFollowUps, choiceOps, decisionOps, dropOps, mdRequestOps, mergeSets, threadsIn, noteOps, statusFollowUps, statusNeedsMd, statusOps, tickOps, withFollowUp, type Fresh } from "../../lib/khg/links-pending.ts";
import { runWriteSet, STALE, type SheetIO, type WriteOp } from "../../lib/khg/write.ts";

const LOG_HEAD = ["Date & time", "Tab", "Key", "What changed", "Old", "New"];
const PI_TAB = "CAPGOODS/App – Pending Items", MC_TAB = "CAPGOODS/App – MD Checklist", OV_TAB = "CAPGOODS/App – RFQ Vendors", LOG_TAB = "CAPGOODS/Dashboard – Change Log";
function fake(init: Record<string, string[][]>, failOn?: (sheet: string, tab: string, n: number) => boolean) {
  const data: Record<string, string[][]> = JSON.parse(JSON.stringify({ [LOG_TAB]: [LOG_HEAD], ...init }));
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

const TH = "19b0c1d2e3f4a5b6";
const PI_HEAD = ["ID", "Pending item", "Vendor", "RFQ", "Status", "Decision / note", "Updated on", "Subject", "Type", "Reminder mail draft", "WhatsApp draft", "Reminder send choice (MD)", "Draft decision (MD, from app)", "MD suggestion for redraft"];
const MC_HEAD = ["ID", "Part", "Item", "Subject", "Date", "Ticked (MD)", "Ticked on", "Note"];
const OV_HEAD = ["Gmail thread ID", "RFQ", "Company", "Our status"];
const sheet = () => ({
  [PI_TAB]: [
    PI_HEAD,
    ["P01", "Approve: EOT crane RFQ", "5 crane makers", "EOT Cranes", "Waiting for MD", "", "12-Dec-2026 10:00", "Cranes", "Our own work", "Dear Sir", "", "", "", "old suggestion"],
    ["P02", "Reply to Premium's question", "Premium", "Spooler DIN 500", "Open", `thread ${TH}`, "12-Dec-2026 10:00", "Spooler", "Vendor asked us – we must reply", "Dear Sir", "", "", "", ""],
    ["P03", "Reminder – geared motor", "7 vendors", "Geared Motor 25 HP", "Open", "", "12-Dec-2026 10:00", "Geared motor", "No reply from vendor – send reminder", "Dear Sir", "", "", "", ""],
  ],
  [MC_TAB]: [
    MC_HEAD,
    ["G01", "Given by MD", "Crane RFQ to be sent", "Cranes", "12-Dec", "", "", "tracked as Pending P01"],
    ["G02", "Given by MD", "Geared motor reminder", "Geared motor", "12-Dec", "", "", "tracked as Pending P03"],
    ["R01", "MD to come back", "Say yes or no on the geared motor reminder (P03)", "Geared motor", "12-Dec", "", "", ""],
    ["R02", "MD to come back", "Crane capacity", "Cranes", "12-Dec", "", "", "see P030"],
  ],
  [OV_TAB]: [OV_HEAD, [TH, "Spooler DIN 500", "Premium", "Query – our reply due"]],
});
const recs = (rows: string[][]) => rows.slice(1).map((r) => Object.fromEntries(rows[0].map((h, i) => [h, r[i] ?? ""])));
const STAMP = "15-Dec-2026 14:05";
const freshOf = (data: Record<string, string[][]>, over: Partial<Fresh> = {}): Fresh => ({
  pending: recs(data[PI_TAB]),
  checklist: recs(data[MC_TAB]),
  vendors: [{ key: TH, rfq: "Spooler DIN 500", name: "Premium", st: recs(data[OV_TAB])[0]?.["Our status"] ?? "Query – our reply due" }],
  ovThreads: recs(data[OV_TAB]).map((r) => r["Gmail thread ID"]),
  stamp: STAMP,
  ...over,
});
const run = (io: SheetIO, ops: WriteOp[] | string, actionId = "a1") => {
  if (typeof ops === "string") throw new Error("refused: " + ops);
  return runWriteSet(io, { actionId, user: "deepak@laserpowerinfra.com", ops, now: new Date("2026-12-15T08:35:00Z") });
};
const cellOf = (data: Record<string, string[][]>, tab: string, id: string, head: string) => {
  const rows = data[tab];
  return rows.find((r, i) => i > 0 && r[0] === id)?.[rows[0].indexOf(head)] ?? "";
};

describe("L3 – the MD's decision writes only the decision cell", () => {
  it("Approve is not send: decision text as the app writes it, the suggestion cell cleared, status untouched, logged", async () => {
    const { io, data } = fake(sheet());
    const ops = decisionOps({ id: "P01", decision: "approve", shown: { status: "Waiting for MD", decision: "" } }, freshOf(data));
    expect(await run(io, ops)).toEqual({ ok: true, already: false, written: 2 });
    expect(cellOf(data, PI_TAB, "P01", "Draft decision (MD, from app)")).toBe("APPROVED – by MD 15-Dec-2026 14:05 (not sent yet)");
    expect(cellOf(data, PI_TAB, "P01", "MD suggestion for redraft")).toBe("");
    expect(cellOf(data, PI_TAB, "P01", "Status")).toBe("Waiting for MD");
    expect(cellOf(data, PI_TAB, "P01", "Reminder send choice (MD)")).toBe("");
    expect(data[MC_TAB]).toEqual(sheet()[MC_TAB]);
    expect(data[LOG_TAB][1].slice(1, 4)).toEqual(["App – Pending Items", "P01", "Draft decision (MD, from app) [by deepak@laserpowerinfra.com; action a1]"]);
  });
  it("Redraft, Hold and a suggestion write the app's texts; a suggestion needs its text; Approve only on an approval draft", async () => {
    const { io, data } = fake(sheet());
    const shown = { status: "Open", decision: "" };
    await run(io, decisionOps({ id: "P03", decision: "redraft", shown }, freshOf(data)), "a1");
    expect(cellOf(data, PI_TAB, "P03", "Draft decision (MD, from app)")).toBe("REDRAFT – asked by MD 15-Dec-2026 14:05");
    await run(io, decisionOps({ id: "P03", decision: "hold", shown: { status: "Open", decision: "REDRAFT – asked by MD 15-Dec-2026 14:05" } }, freshOf(data)), "a2");
    expect(cellOf(data, PI_TAB, "P03", "Draft decision (MD, from app)")).toBe("HOLD – MD 15-Dec-2026 14:05");
    await run(io, decisionOps({ id: "P03", decision: "suggest", suggestion: " make it shorter ", shown: { status: "Open", decision: "HOLD – MD 15-Dec-2026 14:05" } }, freshOf(data)), "a3");
    expect(cellOf(data, PI_TAB, "P03", "Draft decision (MD, from app)")).toBe("REDRAFT WITH MD SUGGESTION – 15-Dec-2026 14:05");
    expect(cellOf(data, PI_TAB, "P03", "MD suggestion for redraft")).toBe("make it shorter");
    expect(cellOf(data, PI_TAB, "P03", "Status")).toBe("Open");
    expect(decisionOps({ id: "P03", decision: "suggest", suggestion: "  ", shown }, freshOf(data))).toBe("Please type your suggestion.");
    expect(typeof decisionOps({ id: "P03", decision: "approve", shown }, freshOf(data))).toBe("string");
    expect(typeof decisionOps({ id: "P99", decision: "hold", shown }, freshOf(data))).toBe("string");
  });
  it("refuses a decision on a row that changed since the page loaded", async () => {
    const { io, data } = fake(sheet());
    const ops = decisionOps({ id: "P01", decision: "hold", shown: { status: "Open", decision: "" } }, freshOf(data));
    expect(await run(io, ops)).toEqual({ ok: false, reason: "stale", message: STALE });
    expect(data[PI_TAB]).toEqual(sheet()[PI_TAB]);
  });
  it("No further reminder → status Dropped too, and the checklist rows naming the P## follow (L2)", async () => {
    const { io, data } = fake(sheet());
    await run(io, decisionOps({ id: "P03", decision: "stop", shown: { status: "Open", decision: "" } }, freshOf(data)));
    expect(cellOf(data, PI_TAB, "P03", "Draft decision (MD, from app)")).toBe("NO FURTHER REMINDER – MD 15-Dec-2026 14:05");
    expect(cellOf(data, PI_TAB, "P03", "Status")).toBe("Dropped");
    expect(cellOf(data, PI_TAB, "P03", "Updated on")).toBe(STAMP);
    expect(cellOf(data, MC_TAB, "G02", "Note")).toBe("tracked as Pending P03 – Dropped");
    expect(cellOf(data, MC_TAB, "G02", "Ticked (MD)")).toBe("");
    expect(cellOf(data, MC_TAB, "R01", "Ticked (MD)")).toBe("Yes");
    expect(cellOf(data, MC_TAB, "R01", "Ticked on")).toBe(STAMP);
    expect(cellOf(data, MC_TAB, "R01", "Note")).toBe("Dropped");
    expect(cellOf(data, MC_TAB, "R02", "Note")).toBe("see P030"); // P030 is not P03
    expect(data[OV_TAB]).toEqual(sheet()[OV_TAB]);
  });
  it("on a 'Vendor asked us' row the same button drops the query: DROPPED text, status Dropped, vendor → Query dropped", async () => {
    const { io, data } = fake(sheet());
    await run(io, decisionOps({ id: "P02", decision: "stop", shown: { status: "Open", decision: "" } }, freshOf(data)));
    expect(cellOf(data, PI_TAB, "P02", "Draft decision (MD, from app)")).toBe("DROPPED – MD 15-Dec-2026 14:05");
    expect(cellOf(data, PI_TAB, "P02", "Status")).toBe("Dropped");
    expect(cellOf(data, OV_TAB, TH, "Our status")).toBe("Query dropped");
  });
});

describe("Drop this query / Undo drop", () => {
  it("drop then undo, by pending id: the row and the vendor go there and back; never a second row", async () => {
    const { io, data } = fake(sheet());
    await run(io, dropOps({ pendingId: "P02", undo: false, shownStatus: "Open" }, freshOf(data)), "a1");
    await run(io, dropOps({ pendingId: "P02", undo: true, shownStatus: "Dropped" }, freshOf(data)), "a2");
    expect(cellOf(data, PI_TAB, "P02", "Status")).toBe("Open");
    expect(cellOf(data, PI_TAB, "P02", "Draft decision (MD, from app)")).toBe("UNDO DROP – MD 15-Dec-2026 14:05");
    expect(cellOf(data, OV_TAB, TH, "Our status")).toBe("Query – our reply due");
    expect(data[PI_TAB]).toHaveLength(4);
    expect(data[OV_TAB]).toHaveLength(2);
  });
  it("by thread id (Home screen): finds the 'Vendor asked us' row of that thread; a vendor with no row yet gets one, once", async () => {
    const init = { ...sheet(), [OV_TAB]: [OV_HEAD] };
    const { io, data } = fake(init);
    const f = freshOf(data, { vendors: [{ key: TH, rfq: "Spooler DIN 500", name: "Premium", st: "Query – our reply due" }], ovThreads: [] });
    await run(io, dropOps({ threadId: TH, undo: false }, f), "a1");
    expect(data[OV_TAB][1]).toEqual([TH, "Spooler DIN 500", "Premium", "Query dropped"]);
    expect(cellOf(data, PI_TAB, "P02", "Status")).toBe("Dropped");
    // a second click: the old plan is refused as stale, a new plan sees the vendor already dropped – never a second vendor row
    expect(await run(io, dropOps({ threadId: TH, undo: false }, f), "a2")).toMatchObject({ ok: false, reason: "stale" });
    expect(dropOps({ threadId: TH, undo: false }, freshOf(data))).toBe(STALE);
    expect(data[OV_TAB]).toHaveLength(2);
  });
  it("refuses an unknown pending id, an unknown thread and a stale status", async () => {
    const { io, data } = fake(sheet());
    expect(typeof dropOps({ pendingId: "P99", undo: false }, freshOf(data))).toBe("string");
    expect(typeof dropOps({ threadId: "aaaaaaaaaaaaaaaa", undo: false }, freshOf(data))).toBe("string");
    expect(typeof dropOps({ undo: false }, freshOf(data))).toBe("string");
    expect(dropOps({ pendingId: "P02", undo: false, shownStatus: "In progress" }, freshOf(data))).toBe(STALE);
    expect(dropOps({ pendingId: "P02", undo: true, shownStatus: "Open" }, freshOf(data))).toBe(STALE); // not Dropped: nothing to undo
    // the page was right when read, but the row changes before the write: the engine's own stale check refuses
    const ops = dropOps({ pendingId: "P02", undo: false, shownStatus: "Open" }, freshOf(data));
    data[PI_TAB][2][4] = "Sent";
    expect(await run(io, ops)).toMatchObject({ ok: false, reason: "stale" });
    expect(data[OV_TAB]).toEqual(sheet()[OV_TAB]);
  });
  it("by thread id: the vendor's status is taken from the fresh read – changed meanwhile → stale, nothing planned", async () => {
    const { io, data } = fake(sheet());
    // Home showed "Query – our reply due"; purchase saved "Offer received" before the MD tapped Drop
    data[OV_TAB][1][3] = "Offer received";
    expect(dropOps({ threadId: TH, undo: false }, freshOf(data))).toBe(STALE);
    expect(dropOps({ threadId: TH, undo: true }, freshOf(data))).toBe(STALE);
    // undo while the vendor is still "Query – our reply due" (never dropped): stale too
    data[OV_TAB][1][3] = "Query – our reply due";
    expect(dropOps({ threadId: TH, undo: true }, freshOf(data))).toBe(STALE);
    // planned on a good read, then the vendor changes before the write: `expect` on "Our status" refuses the whole set
    const ops = dropOps({ threadId: TH, undo: false }, freshOf(data));
    data[OV_TAB][1][3] = "Offer received";
    expect(await run(io, ops)).toMatchObject({ ok: false, reason: "stale" });
    expect(cellOf(data, PI_TAB, "P02", "Status")).toBe("Open");
    // ... and the same for the pending row's Status
    data[OV_TAB][1][3] = "Query – our reply due";
    const ops2 = dropOps({ threadId: TH, undo: false }, freshOf(data));
    data[PI_TAB][2][4] = "In progress";
    expect(await run(io, ops2, "a2")).toMatchObject({ ok: false, reason: "stale" });
    expect(cellOf(data, OV_TAB, TH, "Our status")).toBe("Query – our reply due");
  });
  it("by thread id: ALL open 'Vendor asked us' rows of the thread are dropped in one set; undo restores only Dropped rows, never a Sent / Done one", async () => {
    const init = sheet();
    init[PI_TAB].push(["P04", "Second question of Premium", "Premium", "Spooler DIN 500", "In progress", `also ${TH}.`, "", "Spooler", "Vendor asked us – we must reply", "", "", "", "", ""]);
    init[PI_TAB].push(["P05", "Old question of Premium", "Premium", "Spooler DIN 500", "Sent", TH, "", "Spooler", "Vendor asked us – we must reply", "", "", "", "", ""]);
    init[PI_TAB].push(["P06", "Other vendor", "MGM", "Spooler DIN 500", "Open", `${TH}0`, "", "Spooler", "Vendor asked us – we must reply", "", "", "", "", ""]);
    init[MC_TAB].push(["R03", "MD to come back", "Answers for Premium (P02, P04)", "Spooler", "12-Dec", "", "", ""]);
    const { io, data } = fake(init);
    expect(await run(io, dropOps({ threadId: TH, undo: false }, freshOf(data)), "a1")).toMatchObject({ ok: true, already: false });
    expect(["P02", "P04", "P05", "P06"].map((id) => cellOf(data, PI_TAB, id, "Status"))).toEqual(["Dropped", "Dropped", "Sent", "Open"]);
    expect(cellOf(data, OV_TAB, TH, "Our status")).toBe("Query dropped");
    // one checklist row naming both P##: written once, with the final note
    expect(cellOf(data, MC_TAB, "R03", "Note")).toBe("Dropped");
    expect(cellOf(data, MC_TAB, "R03", "Ticked (MD)")).toBe("Yes");
    expect(await run(io, dropOps({ threadId: TH, undo: true }, freshOf(data)), "a2")).toMatchObject({ ok: true, already: false });
    expect(["P02", "P04", "P05", "P06"].map((id) => cellOf(data, PI_TAB, id, "Status"))).toEqual(["Open", "Open", "Sent", "Open"]);
    expect(cellOf(data, PI_TAB, "P05", "Draft decision (MD, from app)")).toBe("");
    expect(cellOf(data, OV_TAB, TH, "Our status")).toBe("Query – our reply due");
  });
  it("one thread-id pattern, the app's: 12 or more hex digits, whole ids only", () => {
    expect(threadsIn("thread 19b0c1d2e3f4 and 19b0c1d2e3f4a5b6c7, not 19b0c1d2e3 or zz19b0c1d2e3f4a5")).toEqual(["19b0c1d2e3f4", "19b0c1d2e3f4a5b6c7"]);
  });
  it("all or none: when the pending write fails, the vendor status is put back", async () => {
    const { io, data } = fake(sheet(), (_s, _t, n) => n === 2);
    expect(await run(io, dropOps({ pendingId: "P02", undo: false }, freshOf(data)))).toMatchObject({ ok: false, reason: "failed" });
    expect(data[OV_TAB]).toEqual(sheet()[OV_TAB]);
    expect(data[PI_TAB]).toEqual(sheet()[PI_TAB]);
    expect(data[LOG_TAB]).toHaveLength(1);
  });
});

describe("L2 – pending status → the MD Checklist rows naming that P##", () => {
  it("Sent / Reminder sent → 'Sent dd-Mon'; Done; Dropped; any other status → nothing", () => {
    const mc = recs(sheet()[MC_TAB]);
    expect(statusFollowUps("P03", "In progress", mc, "15-Dec")).toEqual([]);
    expect(statusFollowUps("P03", "Open", mc, "15-Dec")).toEqual([]);
    const sent = statusFollowUps("P03", "Reminder sent", mc, "15-Dec");
    expect(sent).toEqual([
      { kind: "set", sheet: "CAPGOODS", tab: "App – MD Checklist", key: { header: "ID", value: "G02" }, set: { Note: "tracked as Pending P03 – Sent 15-Dec" }, expect: { Note: "tracked as Pending P03" } },
      { kind: "set", sheet: "CAPGOODS", tab: "App – MD Checklist", key: { header: "ID", value: "R01" }, set: { Note: "Sent 15-Dec", "Ticked (MD)": "Yes" }, expect: { Note: "" } },
    ]);
    expect(statusFollowUps("P03", "Sent", mc, "15-Dec")).toEqual(sent);
    expect(statusFollowUps("P01", "Done", mc, "15-Dec").map((o) => (o.kind === "set" ? [o.key.value, o.set] : null))).toEqual([["G01", { Note: "tracked as Pending P01 – Done" }]]);
    expect(statusFollowUps("P77", "Done", mc, "15-Dec")).toEqual([]);
    // not the MD (rules section 1): the note is written, the MD's tick is never set
    for (const st of ["Done", "Sent"]) for (const o of statusFollowUps("P03", st, mc, "15-Dec", "15-Dec-2026 10:00", false)) expect(o.kind === "set" && ("Ticked (MD)" in o.set || "Ticked on" in o.set)).toBe(false);
    expect(statusFollowUps("P03", "Done", mc, "15-Dec", "", false).length).toBe(statusFollowUps("P03", "Done", mc, "15-Dec").length);
  });
  it("a later status replaces the earlier follow-up text, and the row still names its P##", () => {
    expect(withFollowUp("tracked as Pending P03 – Sent 15-Dec", "Done")).toBe("tracked as Pending P03 – Done");
    expect(withFollowUp("Sent 15-Dec", "Dropped")).toBe("Dropped");
    expect(withFollowUp("", "Done")).toBe("Done");
  });
  it("the status button Done: Status, Updated on and the checklist in one write-set; twice writes nothing more", async () => {
    const { io, data } = fake(sheet());
    const f = () => freshOf(data);
    expect(await run(io, statusOps({ id: "P03", status: "Done", shown: "Open" }, f()), "a1")).toMatchObject({ ok: true, already: false });
    expect(cellOf(data, PI_TAB, "P03", "Status")).toBe("Done");
    expect(cellOf(data, PI_TAB, "P03", "Updated on")).toBe(STAMP);
    expect(cellOf(data, MC_TAB, "G02", "Note")).toBe("tracked as Pending P03 – Done");
    expect(cellOf(data, MC_TAB, "R01", "Ticked (MD)")).toBe("Yes");
    const before = JSON.stringify(data);
    expect(await run(io, statusOps({ id: "P03", status: "Done", shown: "Done" }, f()), "a2")).toEqual({ ok: true, already: true, written: 0 });
    expect(JSON.stringify(data)).toBe(before);
    expect(data[MC_TAB]).toHaveLength(5);
  });
  it("all or none: a failed checklist write puts the pending status back", async () => {
    const { io, data } = fake(sheet(), (_s, _t, n) => n === 2);
    expect(await run(io, statusOps({ id: "P03", status: "Done", shown: "Open" }, freshOf(data)))).toMatchObject({ ok: false, reason: "failed" });
    expect(data[PI_TAB]).toEqual(sheet()[PI_TAB]);
    expect(data[MC_TAB]).toEqual(sheet()[MC_TAB]);
  });
  it("a status that is not the app's is refused; a stale one too; to or from Dropped is the MD's", async () => {
    const { io, data } = fake(sheet());
    expect(typeof statusOps({ id: "P03", status: "Sent by me", shown: "Open" }, freshOf(data))).toBe("string");
    expect(await run(io, statusOps({ id: "P03", status: "In progress", shown: "Waiting for MD" }, freshOf(data)))).toMatchObject({ ok: false, reason: "stale" });
    expect(statusNeedsMd("Open", "Dropped")).toBe(true);
    expect(statusNeedsMd("Dropped", "Open")).toBe(true);
    expect(statusNeedsMd("Open", "Done")).toBe(false);
  });
});

describe("L4 – RFQ vendor 'Answered – reply sent' → its 'Vendor asked us' pending row → Sent", () => {
  it("only the open 'Vendor asked us' row of that thread; with the checklist, its L2 follow-ups too", async () => {
    const init = sheet();
    init[MC_TAB].push(["R03", "MD to come back", "Answer for Premium (P02)", "Spooler", "12-Dec", "", "", ""]);
    const { io, data } = fake(init);
    const f = freshOf(data);
    expect(answeredFollowUps(TH, f.pending)).toEqual([{ kind: "set", sheet: "CAPGOODS", tab: "App – Pending Items", key: { header: "ID", value: "P02" }, set: { Status: "Sent" }, expect: { Status: "Open" } }]);
    expect(answeredFollowUps("ffffffffffffffff", f.pending)).toEqual([]);
    expect(answeredFollowUps("", f.pending)).toEqual([]);
    await run(io, answeredFollowUps(TH, f.pending, f.checklist, "15-Dec", STAMP));
    expect(cellOf(data, PI_TAB, "P02", "Status")).toBe("Sent");
    expect(cellOf(data, PI_TAB, "P02", "Updated on")).toBe(STAMP);
    expect(cellOf(data, MC_TAB, "R03", "Note")).toBe("Sent 15-Dec");
    expect(cellOf(data, MC_TAB, "R03", "Ticked (MD)")).toBe("Yes");
    expect(cellOf(data, PI_TAB, "P03", "Status")).toBe("Open");
    // already Sent: nothing more to write
    expect(answeredFollowUps(TH, freshOf(data).pending)).toEqual([]);
  });
});

describe("two follow-ups that meet on one checklist row", () => {
  it("L4 with two open 'Vendor asked us' rows on the thread and one checklist row naming both: one write, final note, not refused", async () => {
    const init = sheet();
    init[PI_TAB].push(["P04", "Second question of Premium", "Premium", "Spooler DIN 500", "Open", TH, "", "Spooler", "Vendor asked us – we must reply", "", "", "", "", ""]);
    init[MC_TAB].push(["G03", "Given by MD", "Answer Premium", "Spooler", "12-Dec", "", "", "tracked as Pending P02, P04"]);
    const { io, data } = fake(init);
    const f = freshOf(data);
    const ops = answeredFollowUps(TH, f.pending, f.checklist, "15-Dec", STAMP);
    expect(ops.filter((o) => o.tab === "App – MD Checklist")).toHaveLength(1);
    expect(await run(io, ops)).toMatchObject({ ok: true, already: false });
    expect(cellOf(data, PI_TAB, "P02", "Status")).toBe("Sent");
    expect(cellOf(data, PI_TAB, "P04", "Status")).toBe("Sent");
    expect(cellOf(data, MC_TAB, "G03", "Note")).toBe("tracked as Pending P02, P04 – Sent 15-Dec");
  });
  it("mergeSets: same tab and key → one op, the first expect kept, every cell; other ops untouched", () => {
    const a: WriteOp = { kind: "set", sheet: "CAPGOODS", tab: "App – MD Checklist", key: { header: "ID", value: "R01" }, set: { Note: "Done" }, expect: { Note: "" } };
    const b: WriteOp = { kind: "set", sheet: "CAPGOODS", tab: "App – MD Checklist", key: { header: "ID", value: "R01" }, set: { Note: "Done", "Ticked (MD)": "Yes" }, expect: { Note: "" } };
    const c: WriteOp = { kind: "set", sheet: "CAPGOODS", tab: "App – Pending Items", key: { header: "ID", value: "R01" }, set: { Status: "Done" } };
    expect(mergeSets([a, c, b])).toEqual([{ ...a, set: { Note: "Done", "Ticked (MD)": "Yes" } }, c]);
  });
});

describe("L1 – a new MD request → a Pending row and an MD Checklist row", () => {
  it("next P## and next G## (highest + 1), Part 'Given by MD', Note 'tracked as Pending P##'; the same plan twice adds nothing", async () => {
    const { io, data } = fake(sheet());
    const f = freshOf(data);
    const ops = mdRequestOps({ item: " Get a VLF test set quote ", subject: "HV test" }, f);
    await run(io, ops, "a1");
    expect(data[PI_TAB][4].slice(0, 8)).toEqual(["P04", "Get a VLF test set quote", "", "", "Open", "", STAMP, "HV test"]);
    expect(data[MC_TAB][5]).toEqual(["G03", "Given by MD", "Get a VLF test set quote", "HV test", "15-Dec", "", "", "tracked as Pending P04"]);
    expect(await run(io, ops, "a2")).toEqual({ ok: true, already: true, written: 0 });
    expect(data[PI_TAB]).toHaveLength(5);
    expect(data[MC_TAB]).toHaveLength(6);
    expect(mdRequestOps({ item: "  " }, f)).toBe("Type the request first.");
  });
});

describe("send choice, note and the MD Checklist tick", () => {
  it("the send choice writes only its cell, with the app's text; another text is refused", async () => {
    const { io, data } = fake(sheet());
    expect(await run(io, choiceOps({ id: "P03", choice: "Mail + WhatsApp", shown: "" }))).toEqual({ ok: true, already: false, written: 1 });
    expect(cellOf(data, PI_TAB, "P03", "Reminder send choice (MD)")).toBe("Mail + WhatsApp");
    expect(cellOf(data, PI_TAB, "P03", "Draft decision (MD, from app)")).toBe("");
    expect(typeof choiceOps({ id: "P03", choice: "SMS", shown: "" })).toBe("string");
  });
  it("the note writes only its cell, and is refused when someone else changed it", async () => {
    const { io, data } = fake(sheet());
    expect(await run(io, noteOps({ id: "P03", note: " call them Monday ", shown: "" }), "a1")).toMatchObject({ ok: true, written: 1 });
    expect(cellOf(data, PI_TAB, "P03", "Decision / note")).toBe("call them Monday");
    expect(await run(io, noteOps({ id: "P03", note: "x", shown: "" }), "a2")).toMatchObject({ ok: false, reason: "stale" });
  });
  it("a tick writes Yes and the time; un-tick writes No and clears the time; row by its id", async () => {
    const { io, data } = fake(sheet());
    await run(io, tickOps({ id: "R01", ticked: true, shown: "" }, STAMP), "a1");
    expect(data[MC_TAB][3].slice(5, 7)).toEqual(["Yes", STAMP]);
    await run(io, tickOps({ id: "R01", ticked: false, shown: "Yes" }, STAMP), "a2");
    expect(data[MC_TAB][3].slice(5, 7)).toEqual(["No", ""]);
    expect(await run(io, tickOps({ id: "R01", ticked: true, shown: "Yes" }, STAMP), "a3")).toMatchObject({ ok: false, reason: "stale" });
    expect(data[MC_TAB][1]).toEqual(sheet()[MC_TAB][1]);
  });
});

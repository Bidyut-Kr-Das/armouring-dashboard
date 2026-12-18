// The website's changes survive the one-way refresh of the copied sheets (MD 18-Dec-26): every write-set is journaled,
// and the replay puts it back over a fresh copy, without doubling rows and without stale checks.
import { describe, expect, it } from "vitest";
import { withAppend } from "./fake-sheet.ts";
import { replayJournal } from "../../lib/khg/replay.ts";
import { runWriteSet, type SheetIO, type WriteOp } from "../../lib/khg/write.ts";

const LOG_HEAD = ["Date & time", "Tab", "Key", "What changed", "Old", "New"];
const J_HEAD = ["Date & time", "Action", "User", "Ops"];
const PENDING = [["ID", "Status"], ["P01", "Open"], ["P02", "Open"]];
const CLOSED = [["RFQ (card name)", "Status"]];
function fake(init: Record<string, string[][]>) {
  const data: Record<string, string[][]> = JSON.parse(JSON.stringify({ "CAPGOODS/Dashboard – Change Log": [LOG_HEAD], "CAPGOODS/Dashboard – Journal": [J_HEAD], ...init }));
  const io: SheetIO = withAppend({
    read: async (s, t) => JSON.parse(JSON.stringify(data[`${s}/${t}`] ?? [])),
    write: async (s, t, row, cells) => {
      const x = (data[`${s}/${t}`] ??= []);
      while (x.length <= row) x.push([]);
      for (const c of cells) {
        while (x[row].length <= c.col) x[row].push("");
        x[row][c.col] = c.value;
      }
    },
  });
  return { io, data };
}
const setP02: WriteOp = { kind: "set", sheet: "CAPGOODS", tab: "App – Pending Items", key: { header: "ID", value: "P02" }, set: { Status: "Sent" }, expect: { Status: "Open" } };
const close: WriteOp = { kind: "append", sheet: "CAPGOODS", tab: "App – Closed Cards", key: { header: "RFQ (card name)", value: "Drum twisters" }, row: { "RFQ (card name)": "Drum twisters", Status: "Closed" } };

describe("journal and replay", () => {
  it("journals each write-set without its stale checks", async () => {
    const { io, data } = fake({ "CAPGOODS/App – Pending Items": PENDING, "CAPGOODS/App – Closed Cards": CLOSED });
    expect((await runWriteSet(io, { actionId: "a1", user: "md", ops: [setP02, close] })).ok).toBe(true);
    const j = data["CAPGOODS/Dashboard – Journal"];
    expect(j).toHaveLength(2);
    expect(j[1][1]).toBe("a1");
    expect(JSON.parse(j[1][3])[0].expect).toBeUndefined();
  });
  it("puts the changes back after a refresh wiped them, and adds nothing twice", async () => {
    const { io, data } = fake({ "CAPGOODS/App – Pending Items": PENDING, "CAPGOODS/App – Closed Cards": CLOSED });
    await runWriteSet(io, { actionId: "a1", user: "md", ops: [setP02, close] });
    // the refresh: the copied tabs come back as the original has them (the Claude side changed P02 meanwhile)
    data["CAPGOODS/App – Pending Items"] = [["ID", "Status"], ["P01", "Open"], ["P02", "Reminder sent"], ["P03", "Open"]];
    data["CAPGOODS/App – Closed Cards"] = JSON.parse(JSON.stringify(CLOSED));
    const r = await replayJournal(io);
    expect(r).toMatchObject({ actions: 1, written: 3, skipped: [] });
    expect(data["CAPGOODS/App – Pending Items"][2]).toEqual(["P02", "Sent"]);
    expect(data["CAPGOODS/App – Closed Cards"]).toHaveLength(2);
    // a second replay over the same copy writes nothing, and the journal and log do not grow
    expect((await replayJournal(io)).written).toBe(0);
    expect(data["CAPGOODS/App – Closed Cards"]).toHaveLength(2);
    expect(data["CAPGOODS/Dashboard – Journal"]).toHaveLength(2);
    expect(data["CAPGOODS/Dashboard – Change Log"]).toHaveLength(4); // header + the 3 cells of the first write only
  });
  it("skips a line whose row the Claude side removed, and goes on with the rest", async () => {
    const { io, data } = fake({ "CAPGOODS/App – Pending Items": PENDING, "CAPGOODS/App – Closed Cards": CLOSED });
    await runWriteSet(io, { actionId: "a1", user: "md", ops: [setP02] });
    await runWriteSet(io, { actionId: "a2", user: "md", ops: [close] });
    data["CAPGOODS/App – Pending Items"] = [["ID", "Status"], ["P01", "Open"]];
    data["CAPGOODS/App – Closed Cards"] = JSON.parse(JSON.stringify(CLOSED));
    const r = await replayJournal(io);
    expect(r.skipped.map((s) => s.action)).toEqual(["a1"]);
    expect(data["CAPGOODS/App – Closed Cards"]).toHaveLength(2);
  });
  it("refuses a change too long for the journal, writing nothing", async () => {
    const { io, data } = fake({ "CAPGOODS/App – Pending Items": PENDING });
    const big: WriteOp = { ...setP02, set: { Status: "x".repeat(50_000) } };
    expect((await runWriteSet(io, { actionId: "a1", user: "md", ops: [big] })).ok).toBe(false);
    expect(data["CAPGOODS/App – Pending Items"][2]).toEqual(["P02", "Open"]);
  });
});

// Replays the website's own changes on the copied sheets (MD 18-Dec-26). The Cable mfg unit new pages work on COPIES of
// the Claude-side sheets; n8n refreshes every copied tab one way from the originals every 15 minutes ("KHG dashboard
// copies – one-way refresh"), which wipes what the website wrote there. Every website write-set is kept in CAPGOODS
// 'Dashboard – Journal' (lib/khg/write.ts), and this applies the whole journal again, in order, over the fresh copy:
// a change already there writes nothing, a row already there is not added twice, a row the Claude side has since
// removed is skipped. Nothing here ever touches an original sheet.
import { JOURNAL, runWriteSet, type OutCell, type SheetIO, type WriteOp } from "./write.ts";
import type { KhgSheet } from "./live.ts";

/** One read per tab for the whole replay; writes and new rows go to the sheet and into the cached copy. */
export function cachedIO(io: SheetIO): SheetIO {
  const tabs = new Map<string, string[][]>();
  const k = (s: KhgSheet, t: string) => `${s}\n${t}`;
  const put = (rows: string[][], row: number, cells: OutCell[]) => {
    while (rows.length <= row) rows.push([]);
    const r = [...rows[row]];
    for (const c of cells) {
      while (r.length <= c.col) r.push("");
      r[c.col] = c.value;
    }
    rows[row] = r;
  };
  return {
    async read(sheet, tab) {
      if (!tabs.has(k(sheet, tab))) tabs.set(k(sheet, tab), await io.read(sheet, tab));
      return tabs.get(k(sheet, tab))!.map((r) => [...r]);
    },
    async write(sheet, tab, row, cells) {
      await io.write(sheet, tab, row, cells);
      const t = tabs.get(k(sheet, tab));
      if (t) put(t, row, cells);
    },
    async append(sheet, tab, rows) {
      const at = await io.append(sheet, tab, rows);
      const t = tabs.get(k(sheet, tab));
      if (t) rows.forEach((cells, i) => put(t, at + i, cells));
      return at;
    },
  };
}

export type ReplayResult = { actions: number; written: number; skipped: { action: string; why: string }[] };

/** Applies every journal line again, oldest first. Returns counts and the lines that could not be applied (and why). */
export async function replayJournal(io: SheetIO): Promise<ReplayResult> {
  const rows = await io.read(JOURNAL.sheet, JOURNAL.tab);
  const head = (rows[0] ?? []).map((h) => h.trim());
  const ia = head.indexOf("Action"), iu = head.indexOf("User"), io2 = head.indexOf("Ops");
  if (ia < 0 || iu < 0 || io2 < 0) throw new Error("The journal tab has no Action / User / Ops header.");
  const c = cachedIO(io);
  const res: ReplayResult = { actions: 0, written: 0, skipped: [] };
  for (const r of rows.slice(1)) {
    const action = (r[ia] ?? "").trim();
    if (!action) continue;
    res.actions++;
    let ops: WriteOp[];
    try {
      ops = JSON.parse(r[io2] ?? "[]") as WriteOp[];
    } catch {
      res.skipped.push({ action, why: "journal line is not readable" });
      continue;
    }
    const w = await runWriteSet(c, { actionId: action, user: r[iu] || "website", ops, replay: true });
    if (w.ok) res.written += w.written;
    else res.skipped.push({ action, why: w.message });
  }
  return res;
}

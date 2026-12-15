// The fake sheet's append for the write engine's tests: after the tab's last row with anything in it, one row per
// `write` call of the fake (so a test's fail hook counts them like any other write). Returns the first row.
import type { OutCell, SheetIO } from "../../lib/khg/write.ts";

export function withAppend(io: Pick<SheetIO, "read" | "write">): SheetIO {
  return {
    ...io,
    append: async (sheet, tab, rows: OutCell[][]) => {
      const now = await io.read(sheet, tab);
      let last = -1;
      now.forEach((r, i) => { if (r.some((c) => c.trim())) last = i; });
      for (let i = 0; i < rows.length; i++) await io.write(sheet, tab, last + 1 + i, rows[i]);
      return last + 1;
    },
  };
}

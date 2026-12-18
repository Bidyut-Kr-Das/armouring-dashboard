// The KHG Google Sheets of the Cable mfg unit new apps (docs/khg-apps-rules.md section 3): the allow-list, the shape of a
// live read and its pure helpers. Safe in browser code; the reader itself (googleapis, server only) is lib/khg/live-read.ts.

/** The only sheets the apps may open (docs/khg-apps-rules.md section 3). */
export const KHG_SHEETS = {
  CAPGOODS: "1LWcP7_0QCSUl6i8ufg_iBpVX_yiNU7BBi9D0jWKYQ2Q",
  CALLLIST: "1-4_9qiWp5YVPXW5NUWJ3vpCeIt4SXU6G8fwrAGnhzPI",
  MASTER: "14Z7OlHB8lFNSLZ7G2kxRwZWnU4UVGUuzPI5Jq7aNQNc",
  CCVBLDG: "1Sceal6xrvf5iAxWeMABHtQE-148lOqaXclgKABVIYnQ",
  EXTRUDER: "1e6Ujd9VEtYZe2bL2g5vk6uVlg3N98HppHhPc9_7fBE0",
  LANDFILL: "1yH8hWjz0Ivtwo5aZDVc19tX5PWJOQvIhJQAjHAI76bk",
  WALL: "144DJTyNPOiCu9c0owxf8amMTQAgtkSdFybHtj_ByMec",
  CAGES: "1jYCjXSt4IK0Fl7y_MZLNZVOTp1kvZFQx18VZNzizRHo",
  LINTUCIV: "1KZPmSOR2HDpsBgg5g2ZKyTEQSJABdnWnjxpzj0v8eKg",
  LINTUBOQ: "1PgpgUk_c5VWr6d7yWUXXXQXqkssJAhz54mVAJAliDuo",
  /** Project Purchase Execution Tracking – Power BI Data: read only, its ERP purchase parties mark a found vendor as existing (MD 17-Dec-26). */
  PURCHASE: "1tufqtvLbTRmdfyHYRLBuZwp6Lb-Hst_iFlsMwRnwTRQ",
} as const;
export type KhgSheet = keyof typeof KHG_SHEETS;

/** One tab as shown in the sheet (FORMATTED_VALUE), every cell a string. */
export type LiveTab = { tab: string; rows: string[][] };
/** What a live read gave: the tabs asked for (a tab the sheet does not have is left out), or why it could not be read. */
export type LiveRead = { ok: true; at: Date; tabs: LiveTab[] } | { ok: false; reason: "not-configured" | "not-shared" | "error"; message: string };

/** A tab of a live read, or undefined when it is not there. */
export const tabOf = (r: LiveRead, tab: string): LiveTab | undefined => (r.ok ? r.tabs.find((t) => t.tab === tab) : undefined);

/**
 * A tab's rows as records keyed by header text (trimmed; line breaks as a space, as in docs/khg-sheet-map.md), blank rows
 * left out. `headerRow` is the 0-based row of the headers. Columns are found by header, never by letter.
 */
export function records(t: LiveTab | undefined, headerRow = 0): Record<string, string>[] {
  if (!t) return [];
  const head = (t.rows[headerRow] ?? []).map((h) => h.replace(/\s+/g, " ").trim());
  return t.rows
    .slice(headerRow + 1)
    .filter((r) => r.some((c) => c.trim()))
    .map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ""]).filter(([h]) => h)));
}

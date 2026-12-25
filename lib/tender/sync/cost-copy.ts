// The "Cost" costing upload form, read from Claude's copy (user, 25-Dec-26): the real costing link of a docket now comes from
// "Cost – COPY (with LME FORMAT)", where each docket's revisions are merged into one Google Sheet (R0, R1 ... tabs with dates and
// remarks, LME FORMAT on conductor dockets of the last 6 months) and its column D carries that merged link.
// The form still writes to the original sheet, so rows the copy does not have yet (uploads after the copy was made) are taken
// from the original until they are merged into the copy: the copy's rows first, then the original's rows beyond the copy's length.
// Both sheets keep the same row order (the copy was made from the original, rows are only appended by the form).

export const COST_ORIGINAL = { spreadsheetId: "1FK1t7FeAjQ3v4saIxJUS-5KbE6YlQv-8WFQCBRuaxDQ", tab: "Cost" };
export const COST_COPY = { spreadsheetId: "110aEgjp8WiaWPKmW8nsg9SHxHV3CgrcM42bqoOLqc_Q", tab: "Cost" };

/** Pure. The copy's grid (header row included), then the original's rows past the copy's last row. */
export function withNewRows<T extends unknown[]>(copy: T[], original: T[]): T[] {
  if (!copy.length) return original;
  return original.length > copy.length ? [...copy, ...original.slice(copy.length)] : copy;
}

/** Both sheets read; one not read = the other alone (the copy alone never loses a merged link). */
export async function fetchCostGrid<T extends unknown[]>(fetch: (spreadsheetId: string, tab: string) => Promise<T[]>): Promise<T[]> {
  const [copy, original] = await Promise.all([
    fetch(COST_COPY.spreadsheetId, COST_COPY.tab).catch((e) => {
      console.warn(`[Cost] copy not read: ${e instanceof Error ? e.message : e}`);
      return [] as T[];
    }),
    fetch(COST_ORIGINAL.spreadsheetId, COST_ORIGINAL.tab).catch((e) => {
      console.warn(`[Cost] original not read: ${e instanceof Error ? e.message : e}`);
      return [] as T[];
    }),
  ]);
  if (!copy.length && !original.length) throw new Error(`"${COST_COPY.tab}" not read from the copy or the original`);
  return withNewRows(copy, original);
}

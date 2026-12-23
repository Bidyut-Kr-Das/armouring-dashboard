/**
 * Where each parsed costing item goes (user, 23-Dec-26). An item the Smartsheet item sync already entered for the tender
 * and that still has no CVA is completed in place; only the other items become new rows. So a costing sheet parsed after
 * the item sync does not enter every item twice. Matched by item code, each existing row once, oldest first; a row that
 * already has a CVA is never touched.
 */
export function placeCostingRows<T extends { itemCode: string }>(
  existing: { id: number; itemCode: string; cva: string | null }[],
  parsed: T[],
): { fill: { id: number; row: T }[]; add: T[] } {
  const code = (s: string) => s.trim().toUpperCase();
  const open = existing.filter((e) => !e.cva?.trim()).sort((a, b) => a.id - b.id);
  const fill: { id: number; row: T }[] = [];
  const add: T[] = [];
  for (const row of parsed) {
    const i = open.findIndex((e) => code(e.itemCode) === code(row.itemCode));
    if (i < 0) add.push(row);
    else fill.push({ id: open.splice(i, 1)[0].id, row });
  }
  return { fill, add };
}

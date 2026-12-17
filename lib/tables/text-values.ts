// Numbers and dates kept as text in a synced sheet or copy, read as values in SQL.
import { Prisma } from "../generated/prisma/client.ts";

/** A number kept as text ("1,234.5", "12%"), as laser-tender app/sales-contract/page.tsx:75-81 parseNumeric; anything else NULL. */
export const textNum = (col: string) => {
  const v = `rtrim(replace(btrim("${col}"), ',', ''), '%')`;
  return Prisma.raw(`(CASE WHEN ${v} ~ '^-?([0-9]+(\.[0-9]*)?|\.[0-9]+)$' THEN ${v}::float8 END)`);
};
/** A date kept as text, "7-May-2026" / "1-June-26", as YYYY-MM-DD; anything else, or no such day, NULL (never an error). */
export const textDay = (col: string) => {
  const part = (n: number) => `split_part(btrim("${col}"), '-', ${n})`;
  const m = `((position(lower(left(${part(2)}, 3)) in 'janfebmaraprmayjunjulaugsepoctnovdec') + 2) / 3)`;
  const y = `(CASE WHEN length(${part(3)}) = 2 THEN 2000 + ${part(3)}::int ELSE ${part(3)}::int END)`;
  return Prisma.raw(`(CASE WHEN btrim("${col}") ~ '^[0-9]{1,2}-[A-Za-z]{3,9}-([0-9]{2}|(19|20)[0-9]{2})$'
      AND position(lower(left(${part(2)}, 3)) in 'janfebmaraprmayjunjulaugsepoctnovdec') % 3 = 1 THEN
    CASE WHEN ${part(1)}::int BETWEEN 1 AND extract(day FROM make_date(${y}, ${m}, 1) + interval '1 month - 1 day')
      THEN to_char(make_date(${y}, ${m}, ${part(1)}::int), 'YYYY-MM-DD') END END)`);
};

// Last load of the KHG website database (khg.sync_log) and the call list's control values (Stop switch), for the
// Cable mfg unit new pages. Read only. Null when the schema is not there yet (npx prisma migrate deploy).
import { db } from "../db.ts";

export type KhgStatus = {
  loadedAt: Date | null;
  counts: Record<string, number>;
  skipped: Record<string, number>;
  control: { key: string; value: string; changedOn: Date; changedBy: string }[];
};

export async function khgStatus(): Promise<KhgStatus | null> {
  try {
    const [last] = await db.$queryRaw<{ at: Date; counts: Record<string, number>; skipped: Record<string, number> }[]>`SELECT at, counts, skipped FROM khg.sync_log ORDER BY at DESC LIMIT 1`;
    const control = await db.$queryRaw<KhgStatus["control"]>`SELECT key, value, changed_on AS "changedOn", changed_by AS "changedBy" FROM khg.control ORDER BY key`;
    return { loadedAt: last?.at ?? null, counts: last?.counts ?? {}, skipped: last?.skipped ?? {}, control };
  } catch {
    return null;
  }
}

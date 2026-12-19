import { db } from "@/lib/db";

/** Open tenders (deadline today or later) allocated to each person, over every tender desk page (user, 19-Dec-26). */
export async function AllocatedBadges() {
  const rows = await db.$queryRaw<{ name: string; n: number }[]>`
    SELECT a.name, count(DISTINCT m.id)::int AS n
    FROM associations a
    LEFT JOIN tender_associations ta ON ta."associationId" = a.id
    LEFT JOIN tender_merged m ON m.id = ta."tenderMergedId" AND m."deleteRequestedAt" IS NULL
      AND m.deadline >= date_trunc('day', now() AT TIME ZONE 'Asia/Kolkata') - interval '330 minutes'
    GROUP BY a.name ORDER BY n DESC, a.name`;
  if (!rows.length) return null;
  return (
    <div aria-label="Tenders allocated" className="flex flex-wrap items-center gap-1.5">
      <span className="mr-1 text-label font-medium text-ink-2">Allocated, deadline from today</span>
      {rows.map((r) => (
        <span key={r.name} className="inline-flex h-7 items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-label text-ink-2">
          {r.name}
          <span className={`num rounded-full px-1.5 text-xs font-semibold ${r.n ? "bg-accent-soft text-accent-ink" : "bg-hover text-ink-2"}`}>{r.n.toLocaleString("en-IN")}</span>
        </span>
      ))}
    </div>
  );
}

import { LinkSwitch } from "@/components/flow/page";
import { db } from "@/lib/db";
import { TENDER_DESK } from "@/lib/tender-desk/pages";

/** Stage -> tabs whose table has Assigned to (the tx- tender tables); a badge elsewhere opens Find. */
const TENDER_TABS: Record<string, string[]> = { find: ["tenders"], decide: ["approval"], prepare: ["participation", "costing", "declined"], submitted: ["bids"] };

/**
 * Open tenders (deadline today or later) allocated to each person, over every tender desk page (user, 19-Dec-26).
 * A badge filters the page's tender table on that person (`?who=`, read by ./tab.tsx).
 */
export async function AllocatedBadges({ stage, tab, who }: { stage: string; tab: string; who?: string }) {
  const rows = await db.$queryRaw<{ name: string; n: number }[]>`
    SELECT a.name, count(DISTINCT m.id)::int AS n
    FROM associations a
    LEFT JOIN tender_associations ta ON ta."associationId" = a.id
    LEFT JOIN tender_merged m ON m.id = ta."tenderMergedId" AND m."deleteRequestedAt" IS NULL
      AND m.deadline >= date_trunc('day', now() AT TIME ZONE 'Asia/Kolkata') - interval '330 minutes'
    GROUP BY a.name ORDER BY n DESC, a.name`;
  if (!rows.length) return null;
  const here = TENDER_TABS[stage]?.includes(tab) ? `${TENDER_DESK}/${stage}?tab=${tab}` : `${TENDER_DESK}/find?tab=tenders`;
  const options = [
    { value: "", label: "Everyone", href: here },
    ...rows.map((r) => ({ value: r.name, label: r.name, href: `${here}&who=${encodeURIComponent(r.name)}`, count: r.n })),
  ];
  return <LinkSwitch label="Allocated, deadline from today" options={options} current={who ?? ""} />;
}

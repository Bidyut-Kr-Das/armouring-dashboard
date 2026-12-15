import Link from "next/link";
import { Info } from "lucide-react";
import { FlowPage } from "@/components/flow/page";
import { db } from "@/lib/db";
import { todayIst } from "@/lib/tender/logistics-data";
import { scheduleTiles, type SchedulePeriod } from "@/lib/tender/schedule-tiles";
import { prismaDb } from "@/lib/tender/sql";
import { requireFlowUser } from "../../flow/_auth";
import { FlowFrame } from "../../flow/_frame";

export const metadata = { title: "Purchase enquiries by item schedule" };

const ABOUT =
  "Purchase enquiries only, by enquiry date. Km = the item lines' quantity in km (metres converted). Value = km x today's price of the line's ERP item " +
  "in the Circulars price list (PRICE LIST FOR TODAY: today's RM rates, standard drum cost and the standard VA % of its Level 3 name; the below-MOQ " +
  "price when the line is under the item's MOQ), ex GST. Lines marked duplicate are left out. A line whose ERP item is not in the price list adds its km but no value. Click the tile or a period to see the prospective parties.";

const inr = (v: number) => (v >= 1e7 ? `Rs ${(v / 1e7).toFixed(2)} Cr` : `Rs ${(v / 1e5).toFixed(2)} L`);
const km = (v: number) => `${v.toLocaleString("en-IN", { maximumFractionDigits: 1 })} km`;

function Row({ label, p, href }: { label: string; p: SchedulePeriod; href: string }) {
  return (
    <Link href={href} className="grid grid-cols-[4.5rem_1fr_1fr] items-baseline gap-2 rounded-sm hover:bg-hover">
      <span className="text-xs text-ink-2">{label}</span>
      <span className="num font-medium">{km(p.km)}</span>
      <span className="num font-medium" title={p.unpriced ? `${p.unpriced} of ${p.lines} lines have no price-list price` : `${p.lines} lines`}>
        {inr(p.value)}{p.unpriced ? <span className="text-xs text-ink-3"> ({p.unpriced} unpriced)</span> : null}
      </span>
    </Link>
  );
}

export default async function SchedulesPage() {
  await requireFlowUser("/enquiry/schedules");
  const tiles = await scheduleTiles(prismaDb(db), todayIst());
  return (
    <FlowFrame>
      <FlowPage title="Purchase enquiries by item schedule" subtitle="Km and value enquired in the last 1 month, 6 months and 1 year" back={{ href: "/enquiry/enquiries", label: "Enquiries" }}>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(18rem,1fr))] gap-3">
          {tiles.map((t) => (
            <section key={t.schedule} className="card grid gap-2 rounded-xl bg-surface p-3">
              <header className="flex items-start gap-1.5">
                <Link href={`/enquiry/schedules/lines?schedule=${encodeURIComponent(t.schedule)}`} className="min-w-0 flex-1 text-sm font-semibold hover:underline">{t.schedule}</Link>
                {/* what the tile includes, on hover (Puja, 15-Dec-26) */}
                <span title={ABOUT} aria-label={`What this tile shows: ${ABOUT}`} className="cursor-help text-ink-3"><Info className="size-4" aria-hidden /></span>
              </header>
              <div className="grid grid-cols-[4.5rem_1fr_1fr] gap-2 text-xs text-ink-3"><span /><span>Km</span><span>Value (ex GST)</span></div>
              {(["1 month", "6 months", "1 year"] as const).map((label, k) => (
                <Row key={label} label={label} p={[t.m1, t.m6, t.y1][k]} href={`/enquiry/schedules/lines?schedule=${encodeURIComponent(t.schedule)}&period=${encodeURIComponent(label)}`} />
              ))}
            </section>
          ))}
          {!tiles.length && <p className="text-ink-2">No purchase enquiries in the last year.</p>}
        </div>
      </FlowPage>
    </FlowFrame>
  );
}

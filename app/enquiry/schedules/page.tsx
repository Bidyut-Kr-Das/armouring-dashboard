import Link from "next/link";
import { Info } from "lucide-react";
import { FlowPage } from "@/components/flow/page";
import { db } from "@/lib/db";
import { todayIst } from "@/lib/tender/logistics-data";
import { scheduleTiles, type DateRange, type SchedulePeriod } from "@/lib/tender/schedule-tiles";
import { FIT_NOTE, scheduleFitSql, type Fit } from "@/lib/tender/schedule-fit";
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

type FitRow = { schedule: string; fit: Fit; profitTier: string; loadTier: string | null; loadDays: number | null; openKm: number | null };
// Tile colour per company interest (Puja, 15-Dec-26): soft tint + border, the word always shown (never colour alone).
const FIT_STYLE: Record<Fit, string> = {
  "Best fit": "border-good bg-good-soft text-good",
  "Good fit": "border-accent bg-accent-soft text-accent-ink",
  "Low fit": "border-warn bg-warn-soft text-warn",
  Overbooked: "border-bad bg-bad-soft text-bad",
  "Capacity not recorded": "border-line bg-sunken text-ink-2",
};
// The whole tile is tinted (Puja, 15-Dec-26: no tile carried a colour), not only its border.
const FIT_BORDER: Record<Fit, string> = { "Best fit": "border-good bg-good-soft", "Good fit": "border-accent bg-accent-soft", "Low fit": "border-warn bg-warn-soft", Overbooked: "border-bad bg-bad-soft", "Capacity not recorded": "border-line bg-surface" };
const isDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);

export default async function SchedulesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireFlowUser("/enquiry/schedules");
  const sp = await searchParams;
  const today = todayIst();
  const range: DateRange | undefined = isDay(sp.from) || isDay(sp.to) ? { from: isDay(sp.from) ? sp.from : "2000-01-01", to: isDay(sp.to) ? sp.to : today } : undefined;
  const pdb = prismaDb(db);
  const [tiles, fitRows] = await Promise.all([scheduleTiles(pdb, today, range), pdb.query(scheduleFitSql("$1::date"), [today]).then((r) => r.rows as FitRow[])]);
  const fits = new Map(fitRows.map((f) => [f.schedule, f]));
  const rangeLabel = range ? `${range.from === "2000-01-01" ? "Start" : range.from} to ${range.to}` : "";
  const rangeQs = range ? `&from=${range.from}&to=${range.to}` : "";
  return (
    <FlowFrame>
      <FlowPage title="Purchase enquiries by item schedule" subtitle={range ? `Km and value enquired: last 1 month, 6 months, 1 year and ${rangeLabel}` : "Km and value enquired in the last 1 month, 6 months and 1 year"} back={{ href: "/enquiry/enquiries", label: "Enquiries" }}>
        {/* Date range for every tile (Puja, 15-Dec-26): adds a "Selected range" row; the tile then opens that range. */}
        <form className="mb-3 flex flex-wrap items-end gap-2 text-sm">
          <label className="grid gap-0.5 text-xs text-ink-2">From<input type="date" name="from" defaultValue={isDay(sp.from) ? sp.from : ""} className="h-8 rounded-sm border bg-surface px-2 text-sm text-ink" /></label>
          <label className="grid gap-0.5 text-xs text-ink-2">To<input type="date" name="to" defaultValue={isDay(sp.to) ? sp.to : ""} className="h-8 rounded-sm border bg-surface px-2 text-sm text-ink" /></label>
          <button className="h-8 rounded-sm border border-accent bg-accent-soft px-3 text-accent-ink">Apply</button>
          {range && <Link href="/enquiry/schedules" className="h-8 rounded-sm border px-3 leading-8 text-ink-2">Clear</Link>}
          <span className="ml-auto flex flex-wrap items-center gap-1.5 text-xs" title={FIT_NOTE}>
            <span className="text-ink-2">Company interest:</span>
            {(Object.keys(FIT_STYLE) as Fit[]).map((f) => <span key={f} className={`rounded-full border px-2 py-0.5 ${FIT_STYLE[f]}`}>{f}</span>)}
            <Info className="size-4 cursor-help text-ink-3" aria-label={FIT_NOTE} />
          </span>
        </form>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(18rem,1fr))] gap-3">
          {tiles.map((t) => {
            const f = fits.get(t.schedule);
            const fit: Fit = f?.fit ?? "Capacity not recorded";
            return (
            <section key={t.schedule} className={`card grid gap-2 rounded-xl border-2 p-3 ${FIT_BORDER[fit]}`}>
              <header className="flex items-start gap-1.5">
                <Link href={`/enquiry/schedules/lines?schedule=${encodeURIComponent(t.schedule)}${rangeQs}`} className="min-w-0 flex-1 text-sm font-semibold hover:underline">{t.schedule}</Link>
                {/* what the tile includes, on hover (Puja, 15-Dec-26) */}
                <span title={ABOUT} aria-label={`What this tile shows: ${ABOUT}`} className="cursor-help text-ink-3"><Info className="size-4" aria-hidden /></span>
              </header>
              <div className="flex flex-wrap gap-1 text-xs" title={FIT_NOTE}>
                <span className={`rounded-full border px-2 py-0.5 ${FIT_STYLE[fit]}`}>{fit}</span>
                {f && <span className="rounded-full bg-sunken px-2 py-0.5 text-ink-2">Profit {f.profitTier}</span>}
                {f?.loadTier && <span className="rounded-full bg-sunken px-2 py-0.5 text-ink-2">Load {f.loadTier}: {f.loadDays} days ({Math.round(f.openKm ?? 0)} km open)</span>}
              </div>
              <div className="grid grid-cols-[4.5rem_1fr_1fr] gap-2 text-xs text-ink-3"><span /><span>Km</span><span>Value (ex GST)</span></div>
              {(["1 month", "6 months", "1 year"] as const).map((label, k) => (
                <Row key={label} label={label} p={[t.m1, t.m6, t.y1][k]} href={`/enquiry/schedules/lines?schedule=${encodeURIComponent(t.schedule)}&period=${encodeURIComponent(label)}`} />
              ))}
              {t.range && <Row label="Range" p={t.range} href={`/enquiry/schedules/lines?schedule=${encodeURIComponent(t.schedule)}${rangeQs}`} />}
            </section>
            );
          })}
          {!tiles.length && <p className="text-ink-2">No purchase enquiries in the last year.</p>}
        </div>
      </FlowPage>
    </FlowFrame>
  );
}

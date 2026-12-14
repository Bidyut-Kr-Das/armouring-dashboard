import { withdrawnText } from "@/lib/cards/data";
import { istDay } from "@/lib/cards/pva/logic";
import { loadRange, rulesNow } from "@/lib/cards/pva/load";
import { renderPva } from "@/lib/cards/pva/render";
import { plantOf } from "@/lib/plant-request";

// Plan vs Actual card (MD 12-Dec-26, PROVISIONAL) of one date as its template HTML: opened from the Production Cards folder
// and the Plan vs Actual screen, printed by app/cards/pdf (card=pva). ?date=yyyy-mm-dd (today when unset).
export async function GET(req: Request, { params }: { params: Promise<{ plant: string }> }) {
  const plant = await plantOf(params);
  const day = new URL(req.url).searchParams.get("date") ?? istDay();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return new Response("date must be yyyy-mm-dd", { status: 400 });
  const rules = await rulesNow(plant);
  const first = `${day.slice(0, 8)}01`;
  const [today] = await loadRange(plant, day, day, rules);
  const d0 = today.issue?.d0 && today.issue.d0 < day ? today.issue.d0 : day;
  const range = await loadRange(plant, d0 < first ? d0 : first, day, rules);
  const html = renderPva({
    plant,
    day,
    cardNo: today.issue?.cardNo ?? null,
    watermark: today.issue ? (withdrawnText(today.issue) ?? (today.issue.review ? "FOR REVIEW PURPOSE ONLY" : null)) : null,
    actualAt: today.actualAt,
    rows: today.rows,
    month: range.filter((d) => d.day >= first).flatMap((d) => d.rows),
    period: range.filter((d) => d.day >= d0 && d.issue?.id === today.issue?.id),
    rules,
  });
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8" } });
}

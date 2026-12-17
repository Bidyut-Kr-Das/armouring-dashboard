import { cardsFor } from "@/lib/cards/v5/render";
import { PLANTS } from "@/lib/plants";
import { attachment, printPdf } from "@/lib/cards/pdf";
import { plantOf } from "@/lib/plant-request";

// Card as a PDF download. Card pages need a login (page access), so Chrome opens them with the asker's cookie.
export const maxDuration = 60;

const CARDS = new Set(["production", "labour", "drum-requirement", "drum-assembly"]);

export async function GET(req: Request, { params }: { params: Promise<{ plant: string }> }) {
  const plant = await plantOf(params);
  const q = new URL(req.url).searchParams;
  const card = q.get("card") ?? "";
  const issue = q.get("issue") ?? "";
  // One of the 8 cards (guides v1, 26-Nov-26); Poly Park also has 61 = "6A. HT Taping" (MD 15-Dec-26).
  const v5 = /^v5-(\d+)$/.exec(card)?.[1] && cardsFor(plant).some((c) => `v5-${c.no}` === card) ? card.slice(3) : undefined;
  const part = /^p-(1[0-5])$/.exec(card)?.[1]; // Parts 10–15 (MD 12-Dec-26)
  const pva = card === "pva"; // Plan vs Actual of one date (MD 12-Dec-26, PROVISIONAL)
  const date = q.get("date") ?? "";
  if ((!CARDS.has(card) && !v5 && !part && !pva) || !/^\d*$/.test(issue) || (pva && !/^\d{4}-\d{2}-\d{2}$/.test(date))) return new Response("Unknown card", { status: 400 });
  const name = (q.get("name") ?? `${PLANTS[plant].code}_${card}`).replace(/[\\/:*?"<>|]/g, "_");
  // Card 1 prints its template HTML itself (guide v4, 5.4); the other cards print their page.
  const url = pva
    ? new URL(`/${plant}/cards/plan-actual/card?${new URLSearchParams({ date })}`, req.url)
    : part
    ? new URL(`/${plant}/cards/production/part?${new URLSearchParams({ part, ...(issue ? { issue } : {}) })}`, req.url)
    : v5
    ? new URL(`/${plant}/cards/production/v5?${new URLSearchParams({ card: v5, ...(issue ? { issue } : {}), ...Object.fromEntries([...q].filter(([k]) => k === "view" || k === "machine")) })}`, req.url)
    : new URL(`/${plant}/cards/${card === "production" ? "production/card" : card}${issue ? `?issue=${issue}` : ""}`, req.url);

  try {
    const pdf = await printPdf(url.href, req.headers.get("cookie"));
    return new Response(Buffer.from(pdf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": attachment(`${name}.pdf`) } });
  } catch (e) {
    return new Response((e as Error).message, { status: 502 });
  }
}

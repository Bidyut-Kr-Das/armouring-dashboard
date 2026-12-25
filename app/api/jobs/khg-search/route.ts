// GET /api/jobs/khg-search – the automatic vendor search of the Capital goods app (MD, 17-Dec-26: configured in the
// backend, not shown in the app; only the results show). Called by Vercel Cron (vercel.json) every hour of the working
// day. Takes no input and returns only counts, like /api/jobs/market-awards: what to search is decided here
// (lib/khg/search-plan.ts), each search runs on Claude with web search (lib/khg/ai-search.ts) and its answer is saved as
// a 'App – Manager Runs' row (run "Website AI search") that the app's Purchase manager shows and the manager merges into
// the vendor sheet. It writes no vendor tab and sends nothing to anyone. The call list Stop switch stops it.
import { jobAuthorized, unauthorized } from "@/lib/tender/sync/job-auth";
import { connection } from "next/server";
import { loadCapitalGoods } from "@/components/khg/apps/capital-goods/load";
import { VENDOR_TABS, col, isStopped } from "@/lib/khg/apps/capital-goods";
import { searchConfigured, runVendorSearch } from "@/lib/khg/ai-search";
import { resultRow } from "@/lib/khg/links-manager";
import { records, tabOf } from "@/lib/khg/live";
import { clearLive, liveTabs } from "@/lib/khg/live-read";
import { MAX_PER_RUN, searchQueue } from "@/lib/khg/search-plan";
import { sheetIO, writeConfigured } from "@/lib/khg/sheet-io";
import { runWriteSet } from "@/lib/khg/write";
import { switchedOff } from "@/lib/connectors";

export const maxDuration = 300;
/** Do not start another search after this long: one search can take up to 3 minutes. */
const BUDGET_MS = 110_000;

export async function GET(req: Request) {
  if (!jobAuthorized(req)) return unauthorized();
  const off = await switchedOff("khg-search");
  if (off) return off;
  await connection(); // never at build time
  const t0 = Date.now();
  if (!writeConfigured() || !searchConfigured()) return Response.json({ ran: 0, reason: "not configured" });
  clearLive();
  const data = await loadCapitalGoods();
  if (data.error) return Response.json({ ran: 0, reason: data.error }, { status: 503 });
  if (data.cl && isStopped(data.cl.sw)) return Response.json({ ran: 0, reason: "stop switch" });
  const queue = searchQueue(data.mgr, VENDOR_TABS);
  const done: { title: string; ok: boolean; note: string }[] = [];
  for (const it of queue.slice(0, MAX_PER_RUN)) {
    if (done.length && Date.now() - t0 > BUDGET_MS) break;
    // companies already in the mapped tabs go with the prompt, so the answer skips them
    const r = it.tabs.length ? await liveTabs("CAPGOODS", it.tabs) : null;
    const known: Record<string, string[]> = {};
    for (const t of it.tabs) known[t] = r ? records(tabOf(r, t)).map((x) => col(x, "Company") || col(x, "Name")).filter(Boolean) : [];
    const res = await runVendorSearch(it.prompt, known);
    if (!res.ok) {
      done.push({ title: it.title, ok: false, note: res.message });
      continue;
    }
    const ops = resultRow({ title: it.title, text: res.text, model: res.model, searches: res.searches, prompt: it.key ? { key: it.key, shown: it.key.shown } : null, tabs: it.tabs, now: new Date() });
    const w = await runWriteSet(sheetIO(), { actionId: crypto.randomUUID(), user: "KHG auto search (website)", ops }).catch(() => ({ ok: false as const, message: "sheet error" }));
    done.push({ title: it.title, ok: w.ok, note: w.ok ? `${res.searches} web searches` : (w as { message: string }).message });
  }
  if (done.some((d) => d.ok)) clearLive();
  return Response.json({ ran: done.length, ok: done.filter((d) => d.ok).length, left: Math.max(0, queue.length - done.length), done });
}

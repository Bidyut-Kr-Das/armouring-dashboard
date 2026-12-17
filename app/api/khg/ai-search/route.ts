// POST /api/khg/ai-search – run a vendor-search prompt of the Capital goods app on the server (Claude + web search) and
// give the answer back to the page (MD, 17-Dec-26). MD only. Only a prompt the app itself holds can run: one of the
// ChatGPT commands (lib/khg/apps/capital-goods.ts GPTS) or a "Prompt for any AI" row of 'App – Manager Runs', always the
// server's own copy of its text. The answer is saved as a Manager Runs row for the manager to merge into the vendor
// sheet (and the prompt row is marked run); no vendor tab is written and nothing is sent to anyone.
import { z } from "zod";
import { auth } from "@/auth";
import { GPTS, VENDOR_TABS, col } from "@/lib/khg/apps/capital-goods";
import { MGR_TABS, MH, isPrompt, runOf } from "@/lib/khg/apps/purchase-manager";
import { runVendorSearch, tabsNamed } from "@/lib/khg/ai-search";
import { khgWrite, writeRefusal } from "@/lib/khg/guard";
import { records, tabOf } from "@/lib/khg/live";
import { clearLive, liveTabs } from "@/lib/khg/live-read";
import { RESULT_RUN, resultRow } from "@/lib/khg/links-manager";

export const maxDuration = 300;
export const dynamic = "force-dynamic";

const body = z.object({
  actionId: z.string().uuid(),
  /** A ChatGPT command, by its index in GPTS … */
  gpt: z.number().int().min(0).max(50).optional(),
  /** … or a Manager Runs prompt row, by its time, run and step. */
  key: z.object({ at: z.string().max(60).min(1), run: z.string().max(300), step: z.string().max(1000).min(1) }).optional(),
});

const json = (x: unknown, status = 200) => Response.json(x, { status });

export async function POST(req: Request) {
  const user = (await auth())?.user;
  const no = writeRefusal(user, true);
  if (no) return json({ ok: false, message: no }, 403);
  const p = body.safeParse(await req.json().catch(() => null));
  if (!p.success || (p.data.gpt == null) === !p.data.key) return json({ ok: false, message: "The request could not be read. Reload the page." }, 400);

  // The prompt: the server's own text, never the browser's.
  clearLive();
  const tabs = [MGR_TABS.runs, ...VENDOR_TABS];
  const r = await liveTabs("CAPGOODS", tabs);
  if (!r.ok) return json({ ok: false, message: r.message }, 503);
  let title: string, prompt: string, shown = "";
  if (p.data.gpt != null) {
    const g = GPTS[p.data.gpt];
    if (!g) return json({ ok: false, message: "This command is not in the app – reload." }, 400);
    title = g.t;
    prompt = g.x;
  } else {
    const k = p.data.key!;
    const rows = records(tabOf(r, MGR_TABS.runs)).map(runOf).filter((x) => x.at === k.at && x.run === k.run && x.step === k.step && isPrompt(x));
    if (rows.length !== 1) return json({ ok: false, message: "This prompt was not found in the sheet – reload." }, 409);
    title = rows[0].step.replace(/^\s*\u{1F916}\s*Prompt for any AI\s*[–-]?\s*/u, "").trim();
    prompt = rows[0].action;
    shown = rows[0].md;
  }

  // Companies already in the tabs the prompt names, so the answer skips them.
  const known: Record<string, string[]> = {};
  for (const t of tabsNamed(prompt, VENDOR_TABS)) known[t] = records(tabOf(r, t)).map((x) => col(x, "Company") || col(x, "Name")).filter(Boolean);

  const res = await runVendorSearch(prompt, known);
  if (!res.ok) return json(res, 502);

  // Save the answer for the manager (and mark the prompt row run); the answer is returned even if the save fails.
  const now = new Date();
  const saved = await khgWrite({ actionId: p.data.actionId, mdOnly: true, ops: () => resultRow({ title, text: res.text, model: res.model, searches: res.searches, prompt: p.data.key ? { key: p.data.key, shown } : null, now }) });
  return json({ ok: true, text: res.text, model: res.model, searches: res.searches, saved: saved.ok, saveMessage: saved.ok ? `Saved in ${MGR_TABS.runs} (run “${RESULT_RUN}”) for the manager to merge.` : saved.message, header: MH.runs.action });
}

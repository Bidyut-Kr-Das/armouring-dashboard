// Capital goods purchase – the live read (lib/khg/live-read.ts: allow-listed sheets, read only, cached at most 30 s).
// Server only (the reader uses the Google service account): imported by index.tsx alone, never by a client component.
// The shapes and the logic are in lib/khg/apps/capital-goods.ts (pure).
import { records, tabOf } from "@/lib/khg/live";
import { liveTabs } from "@/lib/khg/live-read";
import { APP_TABS, CL_TABS, VENDOR_TABS, assemble, emptyData, stamp, type CapData } from "@/lib/khg/apps/capital-goods";

/** Everything the app shows. A failed read gives the reader's reason and empty lists, never an invented row. */
export async function loadCapitalGoods(): Promise<CapData> {
  const [cg, cl] = await Promise.all([liveTabs("CAPGOODS", [...Object.values(APP_TABS), ...VENDOR_TABS]), liveTabs("CALLLIST", Object.values(CL_TABS))]);
  if (!cg.ok) return emptyData(cg.message);
  const rec = (tab: string) => records(tabOf(cg, tab));
  const vendorTabs: Record<string, string[][]> = {};
  for (const t of VENDOR_TABS) {
    const x = tabOf(cg, t);
    if (x) vendorTabs[t] = x.rows;
  }
  return assemble({
    at: stamp(cg.at),
    log: rec(APP_TABS.log),
    ov: rec(APP_TABS.ov),
    pi: rec(APP_TABS.pi),
    qf: rec(APP_TABS.qf),
    mc: rec(APP_TABS.mc),
    site: rec(APP_TABS.site),
    alerts: rec(APP_TABS.alerts),
    vendorTabs,
    call: cl.ok ? { how: tabOf(cl, CL_TABS.how)?.rows ?? [], control: tabOf(cl, CL_TABS.control)?.rows ?? [] } : null,
  });
}

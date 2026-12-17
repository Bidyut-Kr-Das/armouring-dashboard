// Capital goods purchase – the live read (lib/khg/live-read.ts: allow-listed sheets, read only, cached at most 30 s).
// Server only (the reader uses the Google service account): imported by index.tsx alone, never by a client component.
// The shapes and the logic are in lib/khg/apps/capital-goods.ts and lib/khg/apps/purchase-manager.ts (pure).
import { records, tabOf } from "@/lib/khg/live";
import { liveTabs } from "@/lib/khg/live-read";
import { APP_TABS, CL_TABS, VENDOR_TABS, assemble, emptyData, stamp, type CapData } from "@/lib/khg/apps/capital-goods";
import { MGR_TABS, assembleMgr, nrOf } from "@/lib/khg/apps/purchase-manager";

/** Everything the app shows. A failed read gives the reader's reason and empty lists, never an invented row. */
export async function loadCapitalGoods(): Promise<CapData> {
  const [cg, cl] = await Promise.all([liveTabs("CAPGOODS", [...Object.values(APP_TABS), ...Object.values(MGR_TABS), ...VENDOR_TABS]), liveTabs("CALLLIST", Object.values(CL_TABS))]);
  if (!cg.ok) return emptyData(cg.message);
  const rec = (tab: string) => records(tabOf(cg, tab));
  const vendorTabs: Record<string, string[][]> = {};
  for (const t of VENDOR_TABS) {
    const x = tabOf(cg, t);
    if (x) vendorTabs[t] = x.rows;
  }
  // A new requirement may name its own vendor tab (e.g. "HV Test Lab Vendors"): read those too, for its card's count.
  const nr = rec(MGR_TABS.nr);
  const extra = [...new Set(nr.map(nrOf).map((n) => n.tab).filter((t) => t && !vendorTabs[t]))];
  const nrTabs: Record<string, string[][] | null> = {};
  if (extra.length) {
    const x = await liveTabs("CAPGOODS", extra);
    for (const t of extra) nrTabs[t] = x.ok ? (tabOf(x, t)?.rows ?? null) : null;
  }
  for (const n of nr.map(nrOf)) if (n.tab && vendorTabs[n.tab]) nrTabs[n.tab] = vendorTabs[n.tab];
  const log = rec(APP_TABS.log);
  return assemble({
    at: stamp(cg.at),
    log,
    ov: rec(APP_TABS.ov),
    pi: rec(APP_TABS.pi),
    qf: rec(APP_TABS.qf),
    mc: rec(APP_TABS.mc),
    site: rec(APP_TABS.site),
    alerts: rec(APP_TABS.alerts),
    vendorTabs,
    call: cl.ok ? { how: tabOf(cl, CL_TABS.how)?.rows ?? [], control: tabOf(cl, CL_TABS.control)?.rows ?? [] } : null,
    mgr: assembleMgr({ runs: rec(MGR_TABS.runs), ours: rec(MGR_TABS.ours), nr, misses: rec(MGR_TABS.misses), closed: rec(MGR_TABS.closed), exp: rec(MGR_TABS.exp), vendorTabs, nrTabs, log, now: new Date() }),
  });
}

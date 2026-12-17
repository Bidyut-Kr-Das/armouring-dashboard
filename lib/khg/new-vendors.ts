// The Purchase manager's "New vendors" table (lib/tables/defs-khg-live.ts): a live read of the Capital Goods sheet,
// server only (googleapis through live-read). Each row is marked "Existing vendor" when the company is one of our ERP
// purchase parties (PURCHASE sheet, tab "ONE PAGER - Party"). Vendors entered in a vendor tab in the last 14 days, then every vendor
// the website's auto search found, with the MD's Use / Don't use. Read only; the decision is written by
// components/khg/apps/capital-goods/actions-manager.ts.
import { VENDOR_TABS } from "./apps/capital-goods.ts";
import { MGR_TABS, PARTY_TAB, decisionsOf, markExisting, newVendorRows, nrOf, partiesOf, runOf, searchVendorRows } from "./apps/purchase-manager.ts";
import { records, tabOf } from "./live.ts";
import { liveTabs } from "./live-read.ts";
import type { Row } from "../tables/shared.ts";

export async function loadNewVendors(): Promise<Row[]> {
  const [cg, ph] = await Promise.all([liveTabs("CAPGOODS", [...VENDOR_TABS, MGR_TABS.nr, MGR_TABS.runs, MGR_TABS.pick]), liveTabs("PURCHASE", [PARTY_TAB])]);
  if (!cg.ok) return [];
  const tabs: Record<string, string[][] | null> = {};
  for (const t of VENDOR_TABS) tabs[t] = tabOf(cg, t)?.rows ?? null;
  // A new requirement may keep its vendors in a tab of its own (e.g. "HV Test Lab Vendors").
  const extra = [...new Set(records(tabOf(cg, MGR_TABS.nr)).map(nrOf).map((n) => n.tab).filter((t) => t && !(t in tabs)))];
  if (extra.length) {
    const x = await liveTabs("CAPGOODS", extra);
    if (x.ok) for (const t of extra) tabs[t] = tabOf(x, t)?.rows ?? null;
  }
  const found = searchVendorRows(records(tabOf(cg, MGR_TABS.runs)).map(runOf), decisionsOf(records(tabOf(cg, MGR_TABS.pick))));
  // Purchase history not readable → every row stays "New" (the table still shows; nothing is invented).
  return markExisting([...found, ...newVendorRows(tabs, new Date())], partiesOf(tabOf(ph, PARTY_TAB)?.rows));
}

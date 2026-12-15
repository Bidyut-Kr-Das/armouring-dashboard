"use server";

// Capital goods purchase – the server actions of the vendor sheet ("Save to sheet"), the plant / site editor and the
// call list Stop switch. Each one: input checked, then lib/khg/guard.ts `khgWrite` (who may write; MD only for the
// switch), a fresh read of the rows, and the write-set of lib/khg/links-vendor.ts – all its writes or none
// (docs/khg-apps-rules.md sections 1, 4 and 5: L4, L6, L10). Nothing here sends a mail or a WhatsApp.
import { z } from "zod";
import { APP_TABS, build, pendingOf } from "@/lib/khg/apps/capital-goods";
import { khgWrite } from "@/lib/khg/guard";
import { answeredFollowUps, ddMon } from "@/lib/khg/links-pending";
import { CHECKLIST_TAB, PENDING_TAB, SITE_TAB, VENDORS_TAB, siteSave, siteValue, switchSet, vendorNeedsMd, vendorSave } from "@/lib/khg/links-vendor";
import { records, tabOf } from "@/lib/khg/live";
import { clearLive, liveTabs } from "@/lib/khg/live-read";
import { isMd } from "@/lib/khg/md";
import { istStamp, type WriteResult } from "@/lib/khg/write";

const bad: WriteResult = { ok: false, reason: "refused", message: "Not saved: the form could not be read. Reload the page." };
const text = (max: number) => z.string().max(max);
const actionId = z.string().uuid();

/** Fresh rows (never the 30 s cache) of CAPGOODS tabs, as records by header; a refusal text when the sheet cannot be read. */
async function fresh<T extends string>(tabs: readonly T[]): Promise<Record<T, Record<string, string>[]> | string> {
  clearLive();
  const r = await liveTabs("CAPGOODS", tabs);
  if (!r.ok) return r.message;
  const out = {} as Record<T, Record<string, string>[]>;
  for (const t of tabs) {
    const tab = tabOf(r, t);
    if (!tab) return `The tab '${t}' was not found in the sheet.`;
    out[t] = records(tab);
  }
  return out;
}
/** The RFQ vendors as the page builds them, from the server's own fresh read (Mail Log is only read, never written). */
const vendorsOf = (f: Record<typeof APP_TABS.log | typeof VENDORS_TAB | typeof PENDING_TAB, Record<string, string>[]>) => build(f[APP_TABS.log], f[VENDORS_TAB], f[PENDING_TAB].map(pendingOf).filter((x) => x.id), []);

const vendorIn = z.object({
  actionId,
  shown: z.object({ key: z.string().regex(/^[0-9a-f]{12,200}$/), rfq: text(300), st: text(100), price: text(2000), next: text(2000), rem: text(5000), remind: text(100), del: text(2000), pay: text(2000) }),
  input: z.object({ st: text(100), price: text(200), next: text(1000), rem: text(5000), remind: text(10), del: text(500), pay: text(500) }),
});
export type SaveVendorInput = z.infer<typeof vendorIn>;

/**
 * "Save to sheet" of the vendor sheet → CAPGOODS 'App – RFQ Vendors', the row of the Gmail thread id (+ rule L4).
 * Writer; to or from "Query dropped": MD only. RFQ and Company come from the fresh read, never from the browser.
 */
export async function saveVendor(raw: SaveVendorInput): Promise<WriteResult> {
  const p = vendorIn.safeParse(raw);
  if (!p.success) return bad;
  const { shown, input } = p.data;
  return khgWrite({
    actionId: p.data.actionId,
    // `shown.st` is checked against the fresh read by the plan (stale), so it cannot be used to get past the MD check.
    mdOnly: vendorNeedsMd(shown.st, input.st),
    ops: async (email) => {
      const f = await fresh([APP_TABS.log, VENDORS_TAB, PENDING_TAB, CHECKLIST_TAB]);
      if (typeof f === "string") return f;
      const all = vendorsOf(f).filter((v) => v.key === shown.key);
      const v = all.find((x) => x.rfq === shown.rfq) ?? (all.length === 1 ? all[0] : undefined); // `rfq` only picks among the server's own rows
      const now = new Date(), t = istStamp(now);
      // L4, with the L2 follow-ups of the Pending row going to Sent (the MD Checklist rows that name it).
      return vendorSave({ shown, input, fresh: v && { rfq: v.rfq, name: v.name, st: v.st }, md: isMd({ email }), vendors: f[VENDORS_TAB], answered: (threadId) => answeredFollowUps(threadId, f[PENDING_TAB], f[CHECKLIST_TAB], ddMon(t), t, isMd({ email })), now });
    },
  });
}

const siteIn = z.object({ actionId, name: text(300).min(1), sel: text(200), text: text(300), shown: text(600) });
export type SaveSiteInput = z.infer<typeof siteIn>;

/** Plant / site editor → CAPGOODS 'App – Requirement Site': the requirement's one row (rule L6). */
export async function saveSite(raw: SaveSiteInput): Promise<WriteResult> {
  const p = siteIn.safeParse(raw);
  if (!p.success) return bad;
  return khgWrite({
    actionId: p.data.actionId,
    ops: async (email) => {
      const f = await fresh([SITE_TAB, APP_TABS.log, VENDORS_TAB, PENDING_TAB]);
      if (typeof f === "string") return f;
      // only a requirement the app really has: the RFQs of the fresh data and the source's lists
      return siteSave({ rfqs: vendorsOf(f).map((v) => v.rfq), name: p.data.name, site: siteValue(p.data.sel, p.data.text), shown: p.data.shown, sites: f[SITE_TAB], user: email, now: new Date() });
    },
  });
}

const switchIn = z.object({ actionId, shown: text(100) });
export type SetSwitchInput = z.infer<typeof switchIn>;

/** ⛔ Stop the job / ▶️ Restart the job → CALLLIST 'Control' + a row in CAPGOODS 'App – Alerts' (rule L10). MD only. */
export async function setCallListSwitch(raw: SetSwitchInput): Promise<WriteResult> {
  const p = switchIn.safeParse(raw);
  if (!p.success) return bad;
  return khgWrite({ actionId: p.data.actionId, mdOnly: true, ops: (email) => switchSet({ shown: p.data.shown, user: email, now: new Date() }) });
}

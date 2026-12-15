"use server";

// Capital goods purchase – the server actions of the vendor sheet ("Save to sheet"), the plant / site editor and the
// call list Stop switch. Each one: input checked, then lib/khg/guard.ts `khgWrite` (who may write; MD only for the
// switch), a fresh read of the rows, and the write-set of lib/khg/links-vendor.ts – all its writes or none
// (docs/khg-apps-rules.md sections 1, 4 and 5: L4, L6, L10). Nothing here sends a mail or a WhatsApp.
import { z } from "zod";
import { khgWrite } from "@/lib/khg/guard";
import { answeredFollowUps, ddMon } from "@/lib/khg/links-pending";
import { CHECKLIST_TAB, PENDING_TAB, SITE_TAB, VENDORS_TAB, siteSave, siteValue, switchSet, vendorSave } from "@/lib/khg/links-vendor";
import { records, tabOf } from "@/lib/khg/live";
import { clearLive, liveTabs } from "@/lib/khg/live-read";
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

const vendorIn = z.object({
  actionId,
  shown: z.object({ key: text(200), rfq: text(300), name: text(300), st: text(100), price: text(2000), next: text(2000), rem: text(5000), remind: text(100), del: text(2000), pay: text(2000) }),
  input: z.object({ st: text(100), price: text(200), next: text(1000), rem: text(5000), remind: text(10), del: text(500), pay: text(500) }),
});
export type SaveVendorInput = z.infer<typeof vendorIn>;

/** "Save to sheet" of the vendor sheet → CAPGOODS 'App – RFQ Vendors', the row of the Gmail thread id (+ rule L4). */
export async function saveVendor(raw: SaveVendorInput): Promise<WriteResult> {
  const p = vendorIn.safeParse(raw);
  if (!p.success) return bad;
  return khgWrite({
    actionId: p.data.actionId,
    ops: async () => {
      const f = await fresh([VENDORS_TAB, PENDING_TAB, CHECKLIST_TAB]);
      if (typeof f === "string") return f;
      const now = new Date(), t = istStamp(now);
      // L4, with the L2 follow-ups of the Pending row going to Sent (the MD Checklist rows that name it).
      return vendorSave({ shown: p.data.shown, input: p.data.input, vendors: f[VENDORS_TAB], answered: (threadId) => answeredFollowUps(threadId, f[PENDING_TAB], f[CHECKLIST_TAB], ddMon(t), t), now });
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
      const f = await fresh([SITE_TAB]);
      if (typeof f === "string") return f;
      return siteSave({ name: p.data.name, site: siteValue(p.data.sel, p.data.text), shown: p.data.shown, sites: f[SITE_TAB], user: email, now: new Date() });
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

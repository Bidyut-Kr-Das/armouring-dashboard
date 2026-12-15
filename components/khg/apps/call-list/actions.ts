"use server";

// Vendor call list – "Save result" (docs/khg-apps-rules.md rule L9). One action = one write-set through khgWrite
// (lib/khg/guard.ts): the signed-in user is checked there (admin / director, never a view-only login), the row is
// planned from a fresh read of the sheet (lib/khg/links-calls.ts) and written by the engine. Nothing is sent.
import { z } from "zod";
import { khgWrite } from "@/lib/khg/guard";
import { records, tabOf } from "@/lib/khg/live";
import { clearLive, liveTabs } from "@/lib/khg/live-read";
import { planCallResult } from "@/lib/khg/links-calls";
import type { WriteResult } from "@/lib/khg/write";

const In = z.object({
  actionId: z.string().regex(/^[0-9a-zA-Z-]{8,64}$/),
  id: z.string().trim().min(1).max(200),
  co: z.string().max(500),
  rfq: z.string().max(500),
  result: z.string().max(40),
  date: z.string().max(10),
  said: z.string().max(1000),
  who: z.string().max(60),
});
export type SaveCallInput = z.infer<typeof In>;

/** Saves one call result as a row of CALLLIST 'Call Log'. */
export async function saveCallResult(input: SaveCallInput): Promise<WriteResult> {
  const p = In.safeParse(input);
  if (!p.success) return { ok: false, reason: "refused", message: "This call result cannot be saved as written (too long, or the page is out of date) – reload." };
  const { actionId, ...save } = p.data;
  return khgWrite({
    actionId,
    ops: async (email) => {
      clearLive(); // the row is planned on what the sheet holds now, not on a 30 s old read
      const read = await liveTabs("CALLLIST", ["Calls Due", "Call Log"]);
      if (!read.ok) return read.message;
      const due = tabOf(read, "Calls Due"), log = tabOf(read, "Call Log");
      if (!due || !log) return "The call list sheet has no 'Calls Due' or 'Call Log' tab.";
      return planCallResult(save, { due: records(due), log: records(log) }, email, new Date());
    },
  });
}

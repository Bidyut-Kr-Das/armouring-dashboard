import { db } from "@/lib/db";
import { verifyFollowup } from "@/lib/tender/allocation-reminder";
import { splitNames } from "@/lib/tender/enquiry-edit";

/** The docket and person of a follow-up link, while it is valid and the docket is still allocated to that person. */
export async function followupOf(token: string) {
  const who = verifyFollowup(token, process.env.AUTH_SECRET);
  if (!who) return null;
  const t = await db.smartsheetTender.findUnique({ where: { docketNumber: who.docket } });
  return t && splitNames(t.allocatedTo).some((n) => n.toUpperCase() === who.name) ? { ...who, t } : null;
}

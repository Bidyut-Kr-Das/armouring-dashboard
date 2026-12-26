import { connection } from "next/server";
import { auth } from "@/auth";
import { fullAccess } from "@/lib/access/roles";
import { changedOutside } from "@/lib/cached";
import { db } from "@/lib/db";
import { ownRefusal } from "@/lib/tender/own";
import { prismaDb } from "@/lib/tender/sql";
import { approveDraft, rejectDraft } from "@/lib/tender/price-move";
import { docketMove, lastStep, priceMoveStep, setValidity } from "@/lib/tender/price-move-enquiries";
import { istDate } from "@/lib/tender/sync/daily";

// The MD's price-move rule on one docket of the Enquiries list (user, 17-Dec-26). GET ?docket=: the full calculation, for any signed-in
// reader (section 7 of the MD's note). POST { docket, event, decision: "approve" | "reject" }: admins only; approve sends the drafted mails.
// POST { docket, run: true }: the whole rule now, instead of at the next hourly run, admins only.
// POST { docket, quotation, validTill }: the validity read off the quotation, admins only. /api/enquiry is checked as the Enquiry page (proxy.ts).
export const maxDuration = 300;

export async function GET(request: Request) {
  await connection();
  const user = (await auth())?.user;
  if (!user) return Response.json({ error: "Sign in first" }, { status: 401 });
  const docket = new URL(request.url).searchParams.get("docket") ?? "";
  const refused = await ownRefusal(prismaDb(db), user, { docket });
  if (refused) return refused;
  try {
    return Response.json({ ...(await docketMove(db, docket, istDate())), mayDecide: fullAccess(user.role), last: fullAccess(user.role) ? await lastStep(db) : null });
  } catch (e) {
    console.error("[PriceMove] docket:", e);
    return Response.json({ error: "The calculation could not be read. Try again." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  await connection();
  const user = (await auth())?.user;
  if (!user?.email) return Response.json({ error: "Sign in first" }, { status: 401 });
  if (!fullAccess(user.role)) return Response.json({ error: "Only an admin can approve, reject or change the validity" }, { status: 403 });
  const b = await request.json().catch(() => ({}));
  const docket = String(b?.docket ?? ""), today = istDate();
  const refused = await ownRefusal(prismaDb(db), user, { docket });
  if (refused) return refused;
  let note = "", error: string | null = null;
  try {
    if (b?.run === true) {
      await priceMoveStep(db, today, 0); // mails are only drafted, unless auto-send is on
      note = "The rule has run on all enquiries";
    } else if (b?.validTill) {
      error = await setValidity(db, docket, String(b.quotation ?? ""), String(b.validTill), user.email);
      note = "Validity saved";
    } else {
      const id = Number(b?.event);
      const own = Number.isInteger(id) && (await docketMove(db, docket, today)).quotations.some((q) => q.drafts.some((d) => d.id === id));
      if (!own) error = "This draft is no longer waiting for approval";
      else if (b.decision === "approve") {
        const failed = await approveDraft(db, id, user.email, today);
        note = failed ? `Sent the withdrawal, but not the revised quotation: ${failed}` : "Approved and sent";
      } else if (b.decision === "reject") {
        await rejectDraft(db, id, user.email);
        note = "Rejected: no mail sent";
      } else error = "Unknown decision";
    }
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }
  if (error) return Response.json({ error }, { status: 409 });
  changedOutside();
  return Response.json({ ...(await docketMove(db, docket, today)), mayDecide: true, last: await lastStep(db), note });
}

import { changedOutside } from "@/lib/cached";
import { db } from "@/lib/db";
import { updateField } from "@/lib/tender/enquiry-edit";
import { followupClient, handleReply, parseInbound } from "@/lib/tender/followup";
import { withNotifier } from "@/lib/tender/notify";
import { prismaDb } from "@/lib/tender/sql";
import { jobAuthorized, unauthorized } from "@/lib/tender/sync/job-auth";

// WhatsApp replies to the enquiry follow-up (user, 15-Dec-26), with Authorization: Bearer JOB_SECRET.
//   POST /api/whatsapp/inbound   { from: "9198...", text: "...", messageId?: "..." }, or an Evolution API "messages.upsert" webhook.
// The reply is matched to the newest waiting ask sent to that phone, judged, and saved to the docket (lib/tender/followup.ts).
export const maxDuration = 60;

export async function POST(req: Request) {
  if (!jobAuthorized(req)) return unauthorized();
  try {
    const msg = parseInbound(await req.json().catch(() => null));
    if (!msg) return Response.json({ ok: true, matched: false, ignored: true });
    const out = await handleReply(
      { db: prismaDb(db), client: followupClient, notify: withNotifier, save: (actor, docket, field, value) => updateField(db, actor, docket, field, value) },
      msg,
    );
    if ("verdict" in out && out.verdict !== "no_reply") changedOutside();
    return Response.json({ ok: !("error" in out), ...out });
  } catch (e) {
    console.error("[EnquiryFollowup] inbound", e);
    return Response.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}

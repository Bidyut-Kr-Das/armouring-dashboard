import { NextRequest, NextResponse } from "next/server";
import { withLog } from "@/lib/tenderexec/activity-logger";
import { requireJobSecret } from "@/lib/tenderexec/dal";
import { isWhatsAppSlug, sendWhatsAppNotifications, type WhatsAppSlug } from "@/lib/tenderexec/whatsapp-notifications";


const sendWithLog = withLog(
  (slug: WhatsAppSlug) => sendWhatsAppNotifications(slug),
  (result) => ({
    action: "CREATE" as const,
    tableName: "notification:whatsapp",
    details: `${result.dryRun ? "[dry run] " : ""}WhatsApp ${result.key}: sent ${result.sent}/${result.tenders}, no recipient ${result.noRecipient}, failed ${result.failed}`,
    // Scheduler/cron caller — no auth session, so label the actor explicitly.
    userId: null,
    userName: "WhatsApp Notifications",
    userEmail: "reminder@laserpower.in",
  }),
);

/**
 * Called on a schedule (Ofelia) with the external API key. One route per alert:
 * whatsapp-deadline-not-participated, whatsapp-deadline-reason-required, whatsapp-catalogue-missing.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ type: string }> }) {
  const forbidden = requireJobSecret(req);
  if (forbidden) return forbidden;
  const { type } = await params;
  if (!isWhatsAppSlug(type)) return NextResponse.json({ error: "Unknown notification" }, { status: 404 });
  try {
    return NextResponse.json(await sendWithLog(type));
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Internal server error" },
      { status: 500 },
    );
  }
}

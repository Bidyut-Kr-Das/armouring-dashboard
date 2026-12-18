import { NextRequest, NextResponse } from "next/server";
import { requireWriterApi } from "@/lib/tenderexec/dal";
import { sendEmdEmail, statusOf } from "@/lib/tenderexec/emd-edit";


// The source's POST /api/emd/[id]/send-email: the draft goes to n8n (N8N_EMD_WEBHOOK_URL), then "last email sent" is stamped.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireWriterApi();
  if (denied) return denied;
  try {
    const { id } = await params;
    const payload = await req.json().catch(() => undefined);
    return NextResponse.json({ success: true, data: await sendEmdEmail(id, payload) });
  } catch (err) {
    return NextResponse.json({ success: false, error: (err as Error).message ?? "Failed to send email" }, { status: statusOf(err) });
  }
}

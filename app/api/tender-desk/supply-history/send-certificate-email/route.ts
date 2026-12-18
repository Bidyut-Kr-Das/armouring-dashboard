import { NextRequest, NextResponse } from "next/server";
import { requireWriterApi } from "@/lib/tenderexec/dal";
import { statusOf } from "@/lib/tenderexec/emd-edit";
import { sendCertificateEmail } from "@/lib/tenderexec/supply-edit";


// The source's POST /api/supply-history/send-certificate-email: { partyRefNo } -> n8n (N8N_CERTIFICATE_EMAIL_WEBHOOK_URL) with the PDF.
export async function POST(req: NextRequest) {
  const denied = await requireWriterApi();
  if (denied) return denied;
  try {
    const body = await req.json().catch(() => ({}));
    return NextResponse.json({ success: true, ...(await sendCertificateEmail({ partyRefNo: String(body?.partyRefNo ?? "") })) });
  } catch (err) {
    console.error("[send-certificate-email] Failed:", err);
    return NextResponse.json({ success: false, error: (err as Error).message || "Failed to send certificate email" }, { status: statusOf(err) });
  }
}

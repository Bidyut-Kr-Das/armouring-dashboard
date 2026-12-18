import { NextRequest, NextResponse, connection } from "next/server";
import { requireReaderAction } from "@/lib/tenderexec/dal";
import { TenderAttachmentController } from "@/lib/tenderexec/controllers/tenderAttachmentController";


// The source's GET /api/supply-history/[saleBillNumber]/files: the bill's scanned documents (encrypted file ids). Read on /tender-desk (proxy.ts).
// The source's fixed bearer token is replaced by the sign-in.
export async function GET(_req: NextRequest, { params }: { params: Promise<{ saleBillNumber: string }> }) {
  await connection(); // never at build time
  try {
    await requireReaderAction();
    const { saleBillNumber } = await params;
    return NextResponse.json(await TenderAttachmentController.getSupplyBillFiles(saleBillNumber, "Bearer signed-in-session"));
  } catch (err) {
    const e = err as { status?: number; error?: string; message?: string };
    return NextResponse.json({ error: e.error || e.message }, { status: e.status || 500 });
  }
}

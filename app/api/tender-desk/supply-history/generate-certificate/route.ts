import { NextRequest, NextResponse } from "next/server";
import { requireWriterApi } from "@/lib/tenderexec/dal";
import { statusOf } from "@/lib/tenderexec/emd-edit";
import { generateCertificate, rowsOfPartyRef } from "@/lib/tenderexec/supply-edit";

export const maxDuration = 120;

// The source's POST /api/supply-history/generate-certificate: { rows } (or { partyRefNo }) -> the PDF, saved to Drive (X-Drive-Url).
export async function POST(req: NextRequest) {
  const denied = await requireWriterApi();
  if (denied) return denied;
  try {
    const body = await req.json().catch(() => ({}));
    const rows = Array.isArray(body?.rows) ? body.rows : typeof body?.partyRefNo === "string" ? await rowsOfPartyRef(body.partyRefNo) : [];
    const result = await generateCertificate(rows);
    return new NextResponse(new Uint8Array(result.pdfBuffer), {
      headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${result.fileName}"`, "X-Drive-Url": result.driveUrl },
    });
  } catch (err) {
    if (statusOf(err) !== 400) console.error("Certificate generation failed:", err);
    return NextResponse.json({ error: (err as Error).message || "Failed to generate certificate" }, { status: statusOf(err) === 400 ? 400 : 500 });
  }
}

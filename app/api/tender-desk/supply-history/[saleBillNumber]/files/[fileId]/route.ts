import { NextRequest, NextResponse, connection } from "next/server";
import { Readable } from "node:stream";
import { requireReaderAction } from "@/lib/tenderexec/dal";
import { TenderAttachmentController } from "@/lib/tenderexec/controllers/tenderAttachmentController";


// One scanned document of a bill (the source's /api/executive-files/{view,download}/[fileId]): ?download=1 saves it, else it opens inline.
export async function GET(req: NextRequest, { params }: { params: Promise<{ fileId: string }> }) {
  await connection(); // never at build time
  try {
    await requireReaderAction();
    const { fileId } = await params;
    const open = req.nextUrl.searchParams.get("download") ? TenderAttachmentController.downloadFile : TenderAttachmentController.viewFile;
    const { stream, headers } = await open(fileId, "Bearer signed-in-session");
    return new Response(Readable.toWeb(stream) as ReadableStream, { headers });
  } catch (err) {
    const e = err as { status?: number; error?: string; message?: string };
    return NextResponse.json({ error: e.error || e.message }, { status: e.status || 400 });
  }
}

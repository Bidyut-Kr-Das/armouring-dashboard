import { NextRequest, NextResponse } from "next/server";
import fs from "node:fs/promises";
import JSZip from "jszip";
import { requireWriterApi } from "@/lib/tenderexec/dal";
import { getUniqueSupplyDocuments } from "@/lib/tenderexec/services/supplyDocumentZipService";

export const maxDuration = 300;

// The source's POST /api/supply-history/download-documents-zip: { saleBillNumbers } -> one zip of their scanned documents.
// jszip (installed) in place of archiver; built in memory.
export async function POST(req: NextRequest) {
  const denied = await requireWriterApi();
  if (denied) return denied;
  try {
    const { saleBillNumbers } = await req.json();
    if (!Array.isArray(saleBillNumbers) || saleBillNumbers.length === 0) return NextResponse.json({ error: "No sale bill numbers provided" }, { status: 400 });
    const files = await getUniqueSupplyDocuments(saleBillNumbers.map(String));
    if (files.length === 0) return NextResponse.json({ error: "No documents found for the selected records" }, { status: 404 });
    const zip = new JSZip();
    for (const f of files) zip.file(f.filename, await fs.readFile(f.filePath));
    const body = await zip.generateAsync({ type: "uint8array", compression: "DEFLATE", compressionOptions: { level: 6 } });
    return new NextResponse(body as BodyInit, {
      headers: { "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="Supply_Documents_${new Date().toISOString().slice(0, 10)}.zip"`, "Cache-Control": "no-cache" },
    });
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message || "Failed to create zip" }, { status: 500 });
  }
}

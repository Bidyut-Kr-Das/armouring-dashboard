import { connection } from "next/server";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { driveFileBytes } from "@/lib/gtp/real-sheet";
import { realGtpFile } from "@/lib/gtp/desk";
import { realPreview } from "@/lib/gtp/preview";
import { prismaDb } from "@/lib/tender/sql";

// GET /api/gtp/preview?id=<Drive file id of a Real GTP>: one "Real GTP" file for the preview window of the Enquiry desk.
// Our server reads the file from Drive (the app's service account) and answers from our own origin: a PDF or an image as it is (inline), a
// .docx as { html }, anything else or anything too large as { error } (the window then offers the download).
// Signed-in users; only files the daily job listed. Read-only.
export const maxDuration = 60;

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

export async function GET(request: Request) {
  await connection(); // per request: never run at build (it reads the session and the request)
  const id = new URL(request.url).searchParams.get("id") ?? "";
  try {
    const file = await realGtpFile(prismaDb(db), (await auth())?.user, id);
    if (!file.ok) return json({ error: file.error }, file.status);
    const out = await realPreview(file.name, (max) => driveFileBytes(id, max));
    if ("error" in out) return json({ error: out.error }, out.status);
    if ("html" in out) return json({ html: out.html });
    const asciiName = file.name.replace(/[^\x20-\x7E]|["\\]/g, "_");
    return new Response(new Uint8Array(out.bytes), {
      headers: {
        "Content-Type": out.type,
        "Content-Disposition": `inline; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(file.name)}`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    console.error("[GTP] preview:", error);
    return json({ error: error instanceof Error ? error.message : "The file could not be read from Drive" }, 502);
  }
}

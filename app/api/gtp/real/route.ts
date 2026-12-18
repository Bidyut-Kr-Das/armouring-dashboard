import { connection } from "next/server";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { realGtpFile } from "@/lib/gtp/desk";
import { driveFileBytes, NotShared } from "@/lib/gtp/real-sheet";
import { prismaDb } from "@/lib/tender/sql";

// GET /api/gtp/real?id=<Drive file id>: downloads one Real GTP file. The Drive folder is shared only with the app's service
// account, so our server reads the file and hands it over. Signed-in users; only files listed from the GTP sheet.
export const maxDuration = 60;

export async function GET(request: Request) {
  await connection(); // per request: never run at build (it reads the session and the request)
  const id = new URL(request.url).searchParams.get("id") ?? "";
  try {
    const file = await realGtpFile(prismaDb(db), (await auth())?.user, id);
    if (!file.ok) return Response.json({ error: file.error }, { status: file.status });
    const bytes = await driveFileBytes(id, 50 * 1024 * 1024);
    if (!bytes) return Response.json({ error: "This file is too large to download here." }, { status: 413 });
    const asciiName = file.name.replace(/[^\x20-\x7E]|["\\]/g, "_");
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(file.name)}`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    // Not shared with the app's account: Drive itself opens it for a person who has access (user's Pre-approved GTP sheet, 17-Dec-26).
    if (error instanceof NotShared) return Response.redirect(`https://drive.google.com/open?id=${encodeURIComponent(id)}`, 302);
    console.error("[GTP] real:", error);
    return Response.json({ error: error instanceof Error ? error.message : "The file could not be read from Drive" }, { status: 502 });
  }
}

import { connection } from "next/server";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { fileOf } from "@/lib/gtp/desk";
import { gtpFileStream, isGtpFilePath } from "@/lib/gtp/files";
import { prismaDb } from "@/lib/tender/sql";

// GET /api/gtp/file?id=<attachment id>: one Excel file of a docket, for signed-in users. A file uploaded here comes from
// the private store; a row copied from the old app still points at its Google Drive link and is sent there.
export async function GET(request: Request) {
  await connection(); // per request: never run at build (it reads the session and the request)
  try {
    const file = await fileOf(prismaDb(db), (await auth())?.user, new URL(request.url).searchParams.get("id") ?? "");
    if (!file.ok) return Response.json({ error: file.error }, { status: file.status });
    if (!isGtpFilePath(file.url)) return /^https:\/\/(drive|docs)\.google\.com\//.test(file.url) ? Response.redirect(file.url) : Response.json({ error: "This file has no readable address." }, { status: 404 });
    const stored = await gtpFileStream(file.url);
    if (!stored) return Response.json({ error: "The file is not in the store." }, { status: 404 });
    const asciiName = file.name.replace(/[^\x20-\x7E]|["\\]/g, "_");
    return new Response(stored.stream, {
      headers: {
        "Content-Type": file.type || "application/octet-stream",
        "Content-Disposition": `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(file.name)}`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    console.error("[GTP] file:", error);
    return Response.json({ error: "The file could not be read." }, { status: 500 });
  }
}

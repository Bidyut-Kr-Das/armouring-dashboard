import { connection } from "next/server";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { attachmentUrl } from "@/lib/gtp/auto/sources";
import { realGtpBlock } from "@/lib/gtp/desk";
import { prismaDb } from "@/lib/tender/sql";

// GET /api/gtp/real?id=<Smartsheet attachment id> (laser-gtp-generation app/api/real-gtp/route.ts): opens one "Real GTP" file.
// Smartsheet's download links expire, so a fresh one is asked for on every click. Signed-in users; only files the daily job listed.
export async function GET(request: Request) {
  await connection(); // per request: never run at build (it reads the session and the request)
  const id = new URL(request.url).searchParams.get("id") ?? "";
  try {
    const no = await realGtpBlock(prismaDb(db), (await auth())?.user, id);
    if (no) return Response.json({ error: no.error }, { status: no.status });
    const url = await attachmentUrl(id);
    return url ? Response.redirect(url) : Response.json({ error: "Attachment not found in Smartsheet" }, { status: 404 });
  } catch (error) {
    console.error("[GTP] real:", error);
    return Response.json({ error: error instanceof Error ? error.message : "Smartsheet could not be read" }, { status: 502 });
  }
}

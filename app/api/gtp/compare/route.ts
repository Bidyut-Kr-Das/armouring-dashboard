import { connection } from "next/server";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { attachmentUrl } from "@/lib/gtp/auto/sources";
import { compareInfo, runCompare } from "@/lib/gtp/desk";
import { readCapped } from "@/lib/gtp/preview";
import { prismaDb } from "@/lib/tender/sql";

// Compare on the GTP page (app/gtp/_compare.tsx): a docket's Real GTP file against its AUTO GTP draft.
// GET  ?recordId=  the docket's newest stored comparison (signed-in users); its rows are the shared table "gtp-compare-rows".
// POST { recordId, fileId }  reads the file from Smartsheet, compares and stores it (edit.gtp right). No AI, no mail.
export const maxDuration = 60;

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
const broken = (error: unknown) => {
  console.error("[GTP] compare:", error);
  return json({ error: error instanceof Error ? error.message : "The comparison could not be read or made." }, 502);
};

export async function GET(request: Request) {
  await connection(); // per request: never run at build (it reads the session and the request)
  try {
    const out = await compareInfo(prismaDb(db), (await auth())?.user, new URL(request.url).searchParams.get("recordId"));
    return out.ok ? json({ compare: out.compare }) : json({ error: out.error }, out.status);
  } catch (error) {
    return broken(error);
  }
}

export async function POST(request: Request) {
  await connection();
  const body = await request.json().catch(() => ({}));
  try {
    const out = await runCompare(prismaDb(db), (await auth())?.user, body && typeof body === "object" ? body : {}, async (fileId, max) => {
      const url = await attachmentUrl(fileId); // a fresh link each time: Smartsheet's expire in minutes
      if (!url) throw new Error("Attachment not found in Smartsheet");
      const res = await fetch(url, { signal: AbortSignal.timeout(40_000) });
      if (!res.ok) throw new Error(`Download failed (${res.status})`);
      return readCapped(res, max);
    });
    return out.ok ? json({ compare: out.compare }) : json({ error: out.error }, out.status);
  } catch (error) {
    return broken(error);
  }
}

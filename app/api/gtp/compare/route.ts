import { connection } from "next/server";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { compareInfo, runCompare } from "@/lib/gtp/desk";
import { driveFileBytes } from "@/lib/gtp/real-sheet";
import { ownRefusal } from "@/lib/tender/own";
import { prismaDb } from "@/lib/tender/sql";

// Compare on the Enquiry desk (app/enquiry/_gtp-compare.tsx): a docket's Real GTP file against its AUTO GTP draft.
// GET  ?recordId=  the docket's newest stored comparison (signed-in users); its rows are the shared table "gtp-compare-rows".
// POST { recordId, fileId }  reads the file from Drive (lib/gtp/real-sheet.ts), compares and stores it (edit.gtp right). No AI, no mail.
export const maxDuration = 300; // a PDF or scan is read by the AI (lib/gtp/read-any.ts)

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
const broken = (error: unknown) => {
  console.error("[GTP] compare:", error);
  return json({ error: error instanceof Error ? error.message : "The comparison could not be read or made." }, 502);
};

export async function GET(request: Request) {
  await connection(); // per request: never run at build (it reads the session and the request)
  try {
    const refused = await ownRefusal(prismaDb(db), (await auth())?.user, { record: new URL(request.url).searchParams.get("recordId") });
    if (refused) return refused;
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
    const refused = await ownRefusal(prismaDb(db), (await auth())?.user, { record: body?.recordId });
    if (refused) return refused;
    const out = await runCompare(prismaDb(db), (await auth())?.user, body && typeof body === "object" ? body : {}, driveFileBytes);
    return out.ok ? json({ compare: out.compare }) : json({ error: out.error }, out.status);
  } catch (error) {
    return broken(error);
  }
}

import { connection } from "next/server";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { attachmentTarget } from "@/lib/tender/smartsheet-attachments";
import { prismaDb } from "@/lib/tender/sql";

// GET /api/enquiry/attachment?id=<attachment id>: opens a docket's annexed attachment. A Smartsheet file gets a fresh download
// link from Smartsheet on each click (its links expire); a stored link is opened as it is.
export async function GET(request: Request) {
  await connection();
  if (!(await auth())?.user) return new Response("Sign in first", { status: 401 });
  const id = new URL(request.url).searchParams.get("id") ?? "";
  try {
    const url = await attachmentTarget(prismaDb(db), id);
    if (!url) return new Response("Attachment not found", { status: 404 });
    return Response.redirect(url, 302);
  } catch (error) {
    console.error("[Attachment]", error);
    return new Response("Smartsheet did not give the file. Try again in a minute.", { status: 502 });
  }
}

import { connection } from "next/server";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { gtpFileStream } from "@/lib/gtp/files";
import { isMailFile } from "@/lib/tender/mail-feed";
import { attachmentTarget } from "@/lib/tender/smartsheet-attachments";
import { FILE_CLOSED, fileClosed, mayOpenAttachment, NOT_YOURS } from "@/lib/tender/own";
import { prismaDb } from "@/lib/tender/sql";

/** A PDF or a picture opens in the browser; anything else, sent by someone outside, is only downloaded. */
async function mailFile(name: string, path: string) {
  const stored = await gtpFileStream(path);
  if (!stored) return new Response("The file is not in the store", { status: 404 });
  const type = { pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg" }[/\.(\w+)$/.exec(name)?.[1].toLowerCase() ?? ""];
  return new Response(stored.stream, {
    headers: {
      "Content-Type": type ?? "application/octet-stream", "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store",
      "Content-Disposition": `${type ? "inline" : "attachment"}; filename="${name.replace(/[^\x20-\x7E]|["\\]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(name)}`,
    },
  });
}

// GET /api/enquiry/attachment?id=<attachment id>: opens a docket's annexed attachment. A Smartsheet file gets a fresh download
// link from Smartsheet on each click (its links expire); a stored link is opened as it is; an enquiry mail's file comes from the private store.
export async function GET(request: Request) {
  await connection();
  const user = (await auth())?.user;
  if (!user) return new Response("Sign in first", { status: 401 });
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!(await mayOpenAttachment(prismaDb(db), user, id))) return new Response(NOT_YOURS, { status: 403 });
  if (await fileClosed(prismaDb(db), user, id)) return new Response(FILE_CLOSED, { status: 403 });
  try {
    const held = /^\d+$/.test(id) ? (await prismaDb(db).query(`SELECT filename, storage_path FROM attachment WHERE id::text = $1`, [id])).rows[0] : null;
    if (held && isMailFile(held.storage_path)) return await mailFile(held.filename, held.storage_path);
    const url = await attachmentTarget(prismaDb(db), id);
    if (!url) return new Response("Attachment not found", { status: 404 });
    return Response.redirect(url, 302);
  } catch (error) {
    console.error("[Attachment]", error);
    return new Response("Smartsheet did not give the file. Try again in a minute.", { status: 502 });
  }
}

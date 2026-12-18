import { connection } from "next/server";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { gtpFileStream } from "@/lib/gtp/files";
import { readCapped, realPreview } from "@/lib/gtp/preview";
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

/** A page of our own for the preview window: never script (the sandbox), whatever the file holds. */
const shown = (body: BodyInit, type: string) => new Response(body, { headers: { "Content-Type": type, "Content-Security-Policy": "sandbox", "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store" } });
const said = (text: string) => shown(`<!doctype html><meta charset="utf-8"><body style="font:14px system-ui;color:#555;display:grid;place-items:center;height:90vh;margin:0;text-align:center;padding:24px">${text}</body>`, "text/html; charset=utf-8");

/** &preview=1 (user, 18-Dec-26): a Smartsheet file read by our server and shown from our own origin, as the Real GTP preview (lib/gtp/preview.ts):
 *  a PDF or a picture as it is, Word and Excel as a simple page, anything else as its text. Nothing is downloaded by the browser. */
async function preview(name: string, url: string) {
  const out = await realPreview(name, async (max) => readCapped(await fetch(url), max));
  if ("error" in out) return said(out.error);
  if ("html" in out) return shown(out.html, "text/html; charset=utf-8");
  return new Response(new Uint8Array(out.bytes), { headers: { "Content-Type": out.type, "Content-Disposition": "inline", "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store" } });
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
    if (new URL(request.url).searchParams.get("preview")) return /^smartsheet:/.test(held?.storage_path ?? "") ? await preview(held.filename, url) : Response.redirect(url, 302); // a link to another site opens there
    return Response.redirect(url, 302);
  } catch (error) {
    console.error("[Attachment]", error);
    return new Response("Smartsheet did not give the file. Try again in a minute.", { status: 502 });
  }
}

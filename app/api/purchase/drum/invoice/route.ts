import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { auth } from "@/auth";
import { canRead, canWrite } from "@/lib/access/pages";
import { viewOnly } from "@/lib/access/roles";
import { dbFor } from "@/lib/db";
import { isInvoicePath } from "@/lib/drum-purchase/invoice-photo";
import { PHOTO_MAX_BYTES, PHOTO_TYPES, photoStream } from "@/lib/factory/photos";

// Invoice photos of drum material arrivals (Purchase > Packing material > Drum > Receipts).
//   POST                 a short-lived token to put one photo straight into the private store (a photo is larger than a
//                        server action may take): people who can change the Purchase page only.
//   GET  ?id=<receipt>   that arrival's photo, for readers of the Purchase page. The store's own address is never shown.
const PAGE = "/purchase";

export async function POST(req: Request) {
  const body = (await req.json()) as HandleUploadBody;
  try {
    const result = await handleUpload({
      body,
      request: req,
      onBeforeGenerateToken: async (pathname) => {
        const user = (await auth())?.user;
        if (!user?.email) throw new Error("Sign in to add a photo.");
        if (viewOnly(user) || !canWrite(user, PAGE)) throw new Error("View only: you cannot add a photo.");
        if (!isInvoicePath(pathname)) throw new Error("Not an invoice photo path.");
        return { allowedContentTypes: [...PHOTO_TYPES], maximumSizeInBytes: PHOTO_MAX_BYTES, addRandomSuffix: true, allowOverwrite: false };
      },
    });
    return Response.json(result);
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 400 });
  }
}

export async function GET(req: Request) {
  const user = (await auth())?.user;
  if (!user?.email) return new Response("Sign in to see the photo.", { status: 401 });
  if (!canRead(user, PAGE)) return new Response("Not authorized.", { status: 403 });
  const id = Number(new URL(req.url).searchParams.get("id"));
  const r = Number.isInteger(id) ? await dbFor("kgp").dpReceipt.findUnique({ where: { id }, select: { photoPath: true } }) : null;
  const photo = r?.photoPath && isInvoicePath(r.photoPath) ? await photoStream(r.photoPath) : null;
  if (!photo) return new Response("Not found", { status: 404 });
  return new Response(photo.stream, { headers: { "Content-Type": photo.blob.contentType, "Cache-Control": "private, max-age=3600" } });
}

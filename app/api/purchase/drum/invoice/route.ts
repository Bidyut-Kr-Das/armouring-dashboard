import { auth } from "@/auth";
import { canRead, canWrite } from "@/lib/access/pages";
import { viewOnly } from "@/lib/access/roles";
import { dbFor } from "@/lib/db";
import { fileStream } from "@/lib/drive/oauth-drive";
import { driveId, PHOTO_MAX_BYTES, PHOTO_TYPES, photoType, putInvoicePhoto } from "@/lib/drum-purchase/invoice-photo";

export const maxDuration = 60;

// Invoice photos of drum material arrivals (Purchase > Packing material > Drum > Receipts), kept in Google Drive (user,
// 24-Dec-26: every uploaded file goes to Google Drive; lib/drum-purchase/invoice-photo.ts).
//   POST multipart: photo (one JPEG, PNG or WebP, 4 MB at most; the page makes it smaller first), ref (words for the
//                   file's name). People who can change the Purchase page only. Answers { ok, photo }: the Drive link
//                   the arrival is then saved with.
//   GET  ?id=<receipt>   that arrival's photo, for readers of the Purchase page: read from Drive by the app's own Drive
//                        login, so the Drive folder is shared with nobody.
const PAGE = "/purchase";
const no = (error: string, status: number) => Response.json({ error }, { status });

export async function POST(req: Request) {
  const user = (await auth())?.user;
  if (!user?.email) return no("Sign in to add a photo.", 401);
  if (viewOnly(user) || !canWrite(user, PAGE)) return no("View only: you cannot add a photo.", 403);
  const form = await req.formData().catch(() => null);
  const f = form?.get("photo");
  if (!(f instanceof File) || !f.size) return no("No photo sent.", 400);
  if (f.size > PHOTO_MAX_BYTES) return no("The photo is over 4 MB. Take it again at a lower quality.", 400);
  const bytes = Buffer.from(await f.arrayBuffer());
  const type = photoType(bytes);
  if (!type) return no("The photo must be a JPEG, PNG or WebP picture.", 400);
  const ref = String(form?.get("ref") ?? "").replace(/[^\w .()-]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
  const stamp = new Date().toISOString().slice(0, 19).replace("T", " ").replace(/:/g, "-");
  try {
    return Response.json({ ok: true, photo: await putInvoicePhoto(`${ref || "Invoice"} ${stamp}.${type === "image/jpeg" ? "jpg" : type.slice(6)}`, bytes, type) });
  } catch (e) {
    console.error("[drum invoice] upload", e instanceof Error ? e.message : e);
    return no("The photo could not be put in Google Drive. Save the arrival without it, or try again.", 502);
  }
}

export async function GET(req: Request) {
  const user = (await auth())?.user;
  if (!user?.email) return new Response("Sign in to see the photo.", { status: 401 });
  if (!canRead(user, PAGE)) return new Response("Not authorized.", { status: 403 });
  const id = Number(new URL(req.url).searchParams.get("id"));
  const r = Number.isInteger(id) ? await dbFor("kgp").dpReceipt.findUnique({ where: { id }, select: { photoPath: true } }) : null;
  const file = driveId(r?.photoPath); // checked to be a photo of the invoice folder when the arrival was saved
  if (!file) return new Response("Not found", { status: 404 });
  try {
    const { stream, type } = await fileStream(file);
    if (!(PHOTO_TYPES as readonly string[]).includes(type)) return new Response("Not found", { status: 404 }); // only a picture is served
    return new Response(stream, { headers: { "Content-Type": type, "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff" } });
  } catch (e) {
    console.error("[drum invoice] read", e instanceof Error ? e.message : e);
    return new Response("The photo could not be read from Google Drive.", { status: 502 });
  }
}

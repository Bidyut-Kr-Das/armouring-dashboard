import { auth } from "@/auth";
import { canRead } from "@/lib/access/pages";
import { PHOTO_PAGES } from "@/lib/factory/points";
import { dbFor } from "@/lib/db";
import { photoStream } from "@/lib/factory/photos";
import { PLANTS, type PlantId } from "@/lib/plants";

/** One factory photo, for readers of a page that shows them: /api/factory/photo/<id>?plant=kgp. */
export async function GET(req: Request, { params }: RouteContext<"/api/factory/photo/[id]">) {
  const user = (await auth())?.user;
  if (!user?.email) return new Response("Sign in to see photos.", { status: 401 });
  if (!PHOTO_PAGES.some((k) => canRead(user, k))) return new Response("Not authorized.", { status: 403 });
  const plant = new URL(req.url).searchParams.get("plant") ?? "";
  const id = Number((await params).id);
  if (!Object.hasOwn(PLANTS, plant) || !Number.isInteger(id)) return new Response("Not found", { status: 404 });
  const photo = await dbFor(plant as PlantId).factoryPhoto.findUnique({ where: { id }, select: { blobPath: true } });
  const r = photo ? await photoStream(photo.blobPath) : null;
  if (!r) return new Response("Not found", { status: 404 });
  return new Response(r.stream, { headers: { "Content-Type": r.blob.contentType, "Cache-Control": "private, max-age=3600" } });
}

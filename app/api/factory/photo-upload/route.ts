import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { requireEditor } from "@/lib/access/editor";
import { canWrite } from "@/lib/access/pages";
import { parsePhotoPath, PHOTO_MAX_BYTES, PHOTO_TYPES } from "@/lib/factory/photos";
import { PHOTO_PAGES } from "@/lib/factory/points";

// Phase 2: gives the phone a short-lived token to put one photo straight into the store (photos are larger than a
// server action may take). Writers of Material in or Steel to bobbin only; the path must be factory/<plant>/<point>/<file>.
export async function POST(req: Request) {
  const body = (await req.json()) as HandleUploadBody;
  try {
    const result = await handleUpload({
      body,
      request: req,
      onBeforeGenerateToken: async (pathname) => {
        const user = await requireEditor("Sign in to add photos.");
        if (typeof user === "string") throw new Error(user);
        if (!user.email) throw new Error("Sign in to add photos.");
        if (!PHOTO_PAGES.some((k) => canWrite(user, k))) throw new Error("View only: you cannot add photos.");
        if (!parsePhotoPath(pathname)) throw new Error("Not a factory photo path.");
        return { allowedContentTypes: [...PHOTO_TYPES], maximumSizeInBytes: PHOTO_MAX_BYTES, addRandomSuffix: true, allowOverwrite: false };
      },
    });
    return Response.json(result);
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 400 });
  }
}

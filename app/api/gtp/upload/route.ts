import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { uploadBlock } from "@/lib/gtp/desk";
import { GTP_FILE_MAX_BYTES, GTP_FILE_TYPES } from "@/lib/gtp/files";
import { prismaDb } from "@/lib/tender/sql";

// Gives the browser a short-lived token to put one Excel file straight into the private store (a request through the
// server is limited to 4.5 MB on Vercel), as app/api/factory/photo-upload. edit.gtp right; the path must be
// gtp/<docket id>/<file>.xlsx of a docket that exists. The file is recorded afterwards by addGtpFiles (app/gtp/actions.ts).
export async function POST(req: Request) {
  const body = (await req.json()) as HandleUploadBody;
  try {
    const result = await handleUpload({
      body,
      request: req,
      onBeforeGenerateToken: async (pathname) => {
        const no = await uploadBlock(prismaDb(db), (await auth())?.user, pathname);
        if (no) throw new Error(no.error);
        return { allowedContentTypes: [...GTP_FILE_TYPES], maximumSizeInBytes: GTP_FILE_MAX_BYTES, addRandomSuffix: true, allowOverwrite: false };
      },
    });
    return Response.json(result);
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 400 });
  }
}

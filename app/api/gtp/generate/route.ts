import { auth } from "@/auth";
import { db } from "@/lib/db";
import { ownRefusal } from "@/lib/tender/own";
import { prismaDb } from "@/lib/tender/sql";
import { generateDoc } from "@/lib/gtp/desk";
import { generateGtpForRecord } from "@/lib/gtp/generate-for-record";

// POST /api/gtp/generate (laser-gtp-generation app/api/generate/route.ts): the GTP of one docket as DOCX or PDF, from its
// Excel files or its AUTO GTP draft. Needs the edit.gtp right (it takes the next version number). next.config.ts traces
// Chromium and templates/gtp for this path.
export const maxDuration = 300;

const CONTENT_TYPES = { pdf: "application/pdf", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" };

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const user = (await auth())?.user;
  const refused = await ownRefusal(prismaDb(db), user, { record: body?.recordId ?? "" });
  if (refused) return refused;
  const result = await generateDoc(user, body && typeof body === "object" ? body : {}, generateGtpForRecord);
  if (!result.ok) return Response.json({ error: result.error }, { status: result.status });
  // Headers are Latin-1 only; docket numbers can carry en dashes etc.
  const asciiName = result.filename.replace(/[^\x20-\x7E]|["\\]/g, "_");
  return new Response(new Uint8Array(result.buffer), {
    headers: {
      "Content-Type": CONTENT_TYPES[result.format],
      "Content-Disposition": `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(result.filename)}`,
      "X-Generation-Version": String(result.version),
      "Cache-Control": "no-store",
    },
  });
}

import { auth } from "@/auth";
import { db } from "@/lib/db";
import { reviewStep, sendGtpMail } from "@/lib/gtp/desk";
import { generateGtpForRecord } from "@/lib/gtp/generate-for-record";
import { prismaDb } from "@/lib/tender/sql";

// POST /api/gtp/review (laser-gtp-generation app/api/review/route.ts): { recordId, action: "review" | "approve" | "client", ... }.
// "review" prints the PDF and mails it for review, "approve" marks it, "client" mails that same PDF to the client. Needs the
// edit.gtp right. A mail goes out only on this request, which only a person's click makes. next.config.ts traces Chromium for this path.
export const maxDuration = 300;

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const result = await reviewStep(prismaDb(db), (await auth())?.user, body && typeof body === "object" ? body : {}, { generate: generateGtpForRecord, send: sendGtpMail });
  return result.ok ? Response.json({ review: result.review }) : Response.json({ error: result.error }, { status: result.status });
}

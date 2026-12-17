import { connection } from "next/server";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { generateGtpForRecord } from "@/lib/gtp/generate-for-record";
import { draftGtpMail, sendFinalGtp, sendViaN8n } from "@/lib/tender/gtp-mail";
import { prismaDb } from "@/lib/tender/sql";

// GET /api/enquiry/gtp-mail?docket=&record=&instructions=: the final GTP mail drafted as the technical team sends it (one PDF attachment).
// POST { recordId, runId, to, cc, subject, message, attachmentName, again? }: makes the PDF and mails it through n8n (user, 17-Dec-26).
// Only a person's click on Send calls it. next.config.ts traces Chromium and templates/gtp for this path.
export const maxDuration = 300;

export async function POST(request: Request) {
  await connection();
  const body = await request.json().catch(() => ({}));
  try {
    const r = await sendFinalGtp(prismaDb(db), (await auth())?.user, body && typeof body === "object" ? body : {}, { generate: generateGtpForRecord, send: sendViaN8n });
    return r.ok ? Response.json({ sent: r.sent }) : Response.json({ error: r.error }, { status: r.status });
  } catch (e) {
    console.error("[GTP mail]", e);
    return Response.json({ error: "The mail could not be sent. Open the Mail window again to see if it was recorded." }, { status: 500 });
  }
}

export async function GET(request: Request) {
  await connection();
  if (!(await auth())?.user) return Response.json({ error: "Sign in first" }, { status: 401 });
  const sp = new URL(request.url).searchParams;
  const mail = await draftGtpMail(prismaDb(db), sp.get("docket") ?? "", sp.get("instructions") ?? "", sp.get("record") ?? "");
  return mail ? Response.json(mail) : Response.json({ error: "Docket not found" }, { status: 404 });
}

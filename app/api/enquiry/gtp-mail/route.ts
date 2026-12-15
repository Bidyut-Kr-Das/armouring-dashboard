import { connection } from "next/server";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { draftGtpMail } from "@/lib/tender/gtp-mail";
import { prismaDb } from "@/lib/tender/sql";

// GET /api/enquiry/gtp-mail?docket=&instructions=: the final GTP mail drafted as the technical team sends it (one PDF attachment).
// Drafting only: sending waits for the sending mailbox to be connected (Puja, 15-Dec-26).
export async function GET(request: Request) {
  await connection();
  if (!(await auth())?.user) return Response.json({ error: "Sign in first" }, { status: 401 });
  const sp = new URL(request.url).searchParams;
  const mail = await draftGtpMail(prismaDb(db), sp.get("docket") ?? "", sp.get("instructions") ?? "");
  return mail ? Response.json(mail) : Response.json({ error: "Docket not found" }, { status: 404 });
}

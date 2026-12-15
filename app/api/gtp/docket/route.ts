import { connection } from "next/server";
import { createHash, timingSafeEqual } from "node:crypto";
import { db } from "@/lib/db";
import { enquiryMailRows, mailFiles } from "@/lib/gtp/enquiry-mails";

// GET /api/gtp/docket?docket=ENQ-22389-25-26 (laser-tender app/api/gtp/docket/route.ts)
// For the Laser GTP tool (AUTO GTP): the attachments of the enquiry mails linked to one docket. Read-only.
// The GTP tool is part of this app now (/gtp) and reads the same data in-process (lib/gtp/enquiry-mails.ts); this endpoint stays for the old app until it is stopped.
// Only Laser mails (and mails with no group-company address on them): other group companies' mail is never returned.
// The files themselves are in Google Drive and are served by the Match Emails portal, so each file names that portal's route (`app: "EMAILS"`).

const hash = (s: string) => createHash("sha256").update(s).digest();

/** Bearer JOB_SECRET, compared in constant time, as app/api/jobs/* (laser-tender used its WORKER_API_KEY). No secret set = closed. */
function authorized(req: Request) {
  const secret = process.env.JOB_SECRET;
  const given = req.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  return !!secret && !!given && timingSafeEqual(hash(given), hash(secret));
}

export async function GET(request: Request) {
  await connection(); // per request: never run at build (it reads the session and the request)
  if (!authorized(request)) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const docket = (new URL(request.url).searchParams.get("docket") ?? "").trim();
  if (!/^[A-Za-z0-9/_ -]{3,60}$/.test(docket)) return Response.json({ error: "Invalid docket" }, { status: 400 });

  try {
    const rows = await enquiryMailRows(db, docket);
    const files = mailFiles(rows);
    return Response.json({ docket, mails: rows.length, files });
  } catch (err) {
    console.error("[GtpDocket] DB lookup failed:", err);
    return Response.json({ error: "Database lookup failed" }, { status: 500 });
  }
}

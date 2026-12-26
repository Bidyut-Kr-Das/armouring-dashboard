import { jobAuthorized, unauthorized } from "@/lib/tender/sync/job-auth";
import { connection } from "next/server";
import { changedOutside } from "@/lib/cached";
import { db } from "@/lib/db";
import { switchedOff } from "@/lib/connectors";
import { createCertRequests } from "@/lib/marketing/write";
import { prismaDb } from "@/lib/tender/sql";

// GET /api/jobs/cert-requests: the certificate collection drive's lines from the supply history and the certificates (user,
// 26-Dec-26), called by Vercel Cron (vercel.json). No input, returns only a count; an extra call adds nothing.
export const maxDuration = 300;

export async function GET(req: Request) {
  if (!jobAuthorized(req)) return unauthorized();
  const off = await switchedOff("cert-requests");
  if (off) return off;
  await connection(); // never at build time
  try {
    const created = await createCertRequests(prismaDb(db, 240_000), "cert-requests");
    changedOutside();
    return Response.json({ ok: true, created });
  } catch (err) {
    console.error("[CertRequests]", err);
    return Response.json({ ok: false, error: "certificate requests failed" }, { status: 500 });
  }
}

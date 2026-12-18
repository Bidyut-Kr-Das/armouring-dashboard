import "server-only";

import { auth } from "@/auth";
import { NextResponse, type NextRequest } from "next/server";
import { canWrite } from "@/lib/access/pages";
import { jobAuthorized } from "@/lib/tender/sync/job-auth";

// The tender executive dashboard's guards on our sign-in. Its pages live under /tender-desk: a change needs the write
// grant of that page (the tender role has it, lib/access/pages.ts ROLE_PAGES), where the old app let any signed-in user.
export const TENDER_DESK = "/tender-desk";
export const ADMIN_ROLES = ["admin", "developer"] as const;

/** Signed in, any grant: for server actions that only read. */
export async function requireReaderAction() {
  const session = await auth();
  if (!session?.user) throw new Error("Unauthorized: Please sign in");
  return session.user;
}

// For server actions: they bypass proxy page guards, so each mutating action must check itself.
export async function requireUserAction() {
  const user = await requireReaderAction();
  if (!canWrite(user, TENDER_DESK)) throw new Error("You can view the tender desk, not change it.");
  return user;
}

/** For server actions of the developer tools. */
export async function requireDeveloperAction() {
  const user = await requireReaderAction();
  if (user.role !== "developer") throw new Error("Forbidden: developers only");
  return user;
}

/** For server actions open to admins and developers. */
export async function requireAdminAction() {
  const user = await requireReaderAction();
  if (!(ADMIN_ROLES as readonly string[]).includes(user.role ?? "")) throw new Error("Forbidden: admins only");
  return user;
}

export async function requireAdminApi() {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!(ADMIN_ROLES as readonly string[]).includes(session.user.role ?? "")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  return null;
}

/** Write grant on the tender desk, for API routes that change data. */
export async function requireWriterApi() {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canWrite(session.user, TENDER_DESK)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  return null;
}

export async function requireApiKey(req: NextRequest) {
  const key = process.env.EXTERNAL_API_KEY;
  const bearer = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  const apiKey = req.headers.get("x-api-key") ?? "";
  if (!key || (bearer !== key && apiKey !== key)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return null;
}

/** Developers only, for the settings APIs the old app kept to developers (its proxy.ts developerApiPaths: column-*, sop-responsibilities writes). */
export async function requireDeveloperApi() {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (session.user.role !== "developer") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  return null;
}

/** The scheduler's routes (Ofelia ted-sync.sh: POST, x-api-key): JOB_SECRET as the rest of armouring's jobs (user, 18-Dec-26), not EXTERNAL_API_KEY. */
export function requireJobSecret(req: Request) {
  return jobAuthorized(req) ? null : NextResponse.json({ error: "Unauthorized" }, { status: 401 });
}

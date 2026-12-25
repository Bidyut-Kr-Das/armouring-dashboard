import { auth } from "@/auth";
import { db } from "@/lib/db";
import { csdPage } from "@/lib/tender/csd";
import { prismaDb } from "@/lib/tender/sql";

// GET /api/enquiry/drum-ga?key=<drum size key>: the drum drawing master's GA drawing of one drum size (Puja, 25-Dec-26), as a page.
export async function GET(request: Request) {
  if (!(await auth())?.user) return Response.json({ error: "Sign in first" }, { status: 401 });
  const key = new URL(request.url).searchParams.get("key") ?? "";
  const r = (await prismaDb(db).query(`SELECT drum_code, content FROM drum_ga_template WHERE drum_key = $1`, [key])).rows[0];
  if (!r) return Response.json({ error: "No GA drawing for this drum size" }, { status: 404 });
  return new Response(csdPage(r.content, `GA drawing - ${r.drum_code ?? ""} ${key}`), { headers: { "Content-Type": "text/html; charset=utf-8" } });
}

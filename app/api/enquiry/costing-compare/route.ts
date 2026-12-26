import { connection } from "next/server";
import { auth } from "@/auth";
import { can, NO_PERMISSION } from "@/lib/access/roles";
import { db } from "@/lib/db";
import { tableRefusal } from "@/lib/tables/reader";
import { compareCostings, costingCompareInfo } from "@/lib/tender/costing-compare";
import { todayIst } from "@/lib/tender/logistics-data";
import { ownRefusal } from "@/lib/tender/own";
import { prismaDb } from "@/lib/tender/sql";

// Compare on a docket's costing (app/enquiry/_costing-compare.tsx; user, 16-Dec-26): the newest AI costing against the costing team's newest sheet.
// GET  ?docket=    the stored comparison, for whoever may read its table "tq-costing-diff".
// POST { docket }  reads the team's sheet from Drive, compares and stores it: the right "Compare costings" asks for. No AI, no mail.
export const maxDuration = 120;

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
const broken = (error: unknown) => {
  console.error("[CostingCompare] docket:", error);
  return json({ error: "The comparison could not be read or made. Try again." }, 502);
};

export async function GET(request: Request) {
  await connection();
  const no = await tableRefusal("tq-costing-diff");
  if (no) return no;
  const docket = new URL(request.url).searchParams.get("docket")?.trim();
  if (!docket) return json({ error: "Missing docket" }, 400);
  const refused = await ownRefusal(prismaDb(db), (await auth())?.user, { docket });
  if (refused) return refused;
  try {
    return json({ compare: await costingCompareInfo(prismaDb(db), docket) });
  } catch (error) {
    return broken(error);
  }
}

export async function POST(request: Request) {
  await connection();
  const user = (await auth())?.user;
  if (!user) return json({ error: "Sign in first" }, 401);
  if (!can(user, "edit.enquiry") && !can(user, "edit.tender")) return json({ error: NO_PERMISSION("edit.enquiry") }, 403);
  const body = await request.json().catch(() => null);
  const docket = typeof body?.docket === "string" ? body.docket.trim() : "";
  if (!docket) return json({ error: "Missing docket" }, 400);
  const refused = await ownRefusal(prismaDb(db), (await auth())?.user, { docket });
  if (refused) return refused;
  try {
    const sql = prismaDb(db, 100_000);
    const r = await compareCostings(sql, { today: todayIst(), docket });
    if (!r.compared && !r.errors.length) return json({ error: "This docket needs both an auto costing and an uploaded real costing to compare." }, 409);
    return json({ compare: await costingCompareInfo(sql, docket) });
  } catch (error) {
    return broken(error);
  }
}

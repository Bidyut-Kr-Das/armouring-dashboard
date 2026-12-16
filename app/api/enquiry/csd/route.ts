import { connection } from "next/server";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { csdPage, csdSpec } from "@/lib/tender/csd";
import { splitNameCode } from "@/lib/gtp/auto/parse-item";
import { prismaDb } from "@/lib/tender/sql";

// GET /api/enquiry/csd?doc=<id>: a drawn CSD or drum drawing as a printable page (Print / Save as PDF).
// GET /api/enquiry/csd?item=<id>: the line's CSD fields with their values and sources, to fill before drawing (Puja, 15-Dec-26).
export async function GET(request: Request) {
  await connection();
  if (!(await auth())?.user) return Response.json({ error: "Sign in first" }, { status: 401 });
  const sp = new URL(request.url).searchParams, sql = prismaDb(db);
  const doc = sp.get("doc"), item = sp.get("item");
  if (doc && /^\d+$/.test(doc)) {
    const r = (await sql.query(`SELECT content, file_name FROM item_document WHERE id::text = $1 AND kind IN ('CSD', 'DD') AND content IS NOT NULL`, [doc])).rows[0];
    if (!r) return Response.json({ error: "Drawing not found" }, { status: 404 });
    // two formats (16-Dec-26): ?format=pictorial = materials and spec parameters only; default = with dimensions
    let body = r.content as string;
    try { const both = JSON.parse(body); body = sp.get("format") === "pictorial" ? both.pictorial : both.dimensioned; } catch { /* a drawing kept before the two formats */ }
    return new Response(csdPage(body, r.file_name ?? "CSD"), { headers: { "Content-Type": "text/html; charset=utf-8" } });
  }
  if (item && /^\d+$/.test(item)) {
    const line = (await sql.query(`SELECT propose_erp_item, party_item_name FROM enquiry_item WHERE id::text = $1 AND deleted_at IS NULL`, [item])).rows[0];
    if (!line) return Response.json({ error: "Item line not found" }, { status: 404 });
    const last = (await sql.query(`SELECT inputs FROM item_document WHERE item_id::text = $1 AND kind = 'CSD' AND inputs IS NOT NULL ORDER BY id DESC LIMIT 1`, [item])).rows[0];
    return Response.json(csdSpec(splitNameCode(String(line.propose_erp_item ?? line.party_item_name ?? "")).name, last?.inputs ?? {}));
  }
  return Response.json({ error: "Give doc or item" }, { status: 400 });
}

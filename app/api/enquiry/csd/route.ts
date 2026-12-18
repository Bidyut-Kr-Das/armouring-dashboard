import { connection } from "next/server";
import { auth } from "@/auth";
import { attachment, htmlPdf } from "@/lib/cards/pdf";
import { db } from "@/lib/db";
import { csdPage, csdSpec } from "@/lib/tender/csd";
import { splitNameCode } from "@/lib/gtp/auto/parse-item";
import { hasColumns, kindSet } from "@/lib/access/columns";
import { ownRefusal } from "@/lib/tender/own";
import { prismaDb } from "@/lib/tender/sql";

// GET /api/enquiry/csd?doc=<id>: a drawn CSD or drum drawing as a printable page (Print / Save as PDF).
// &pdf=1: the same page as a PDF download (user, 16-Dec-26). next.config.ts traces Chromium for this path.
// ?saved=<id> in place of ?doc=: a drawing of the library (lib/tender/drawing-library.ts).
// GET /api/enquiry/csd?item=<id>: the line's CSD fields with their values and sources, to fill before drawing (Puja, 15-Dec-26).
export const maxDuration = 60;

export async function GET(request: Request) {
  await connection();
  const user = (await auth())?.user;
  if (!user) return Response.json({ error: "Sign in first" }, { status: 401 });
  const sp = new URL(request.url).searchParams, sql = prismaDb(db);
  const saved = sp.get("saved"), doc = saved ?? sp.get("doc"), item = sp.get("item");
  // a drawing of the library (saved) is of an item, not of a docket: open to all
  const refused = saved ? null : await ownRefusal(sql, user, doc ? { doc } : { item });
  if (refused) return refused;
  // a CSD or a drum drawing, each for those given its columns (lib/access/columns.ts); the fields of ?item= are the CSD's
  const kind = !doc ? "CSD" : (await sql.query(saved ? `SELECT kind FROM drawing_library WHERE id::text = $1` : `SELECT kind FROM item_document WHERE id::text = $1`, [doc])).rows[0]?.kind;
  const set = kindSet(kind);
  if (set && !hasColumns(user, set)) return Response.json({ error: "Not authorized: these columns are not given to you." }, { status: 403 });
  if (doc && /^\d+$/.test(doc)) {
    const r = saved
      ? (await sql.query(`SELECT ${sp.get("format") === "pictorial" ? "without_dimensions" : "with_dimensions"} AS content, kind || ' - ' || item_name AS file_name FROM drawing_library WHERE id::text = $1`, [doc])).rows[0]
      : (await sql.query(`SELECT content, file_name FROM item_document WHERE id::text = $1 AND kind IN ('CSD', 'DD') AND content IS NOT NULL`, [doc])).rows[0];
    if (!r?.content) return Response.json({ error: "Drawing not found" }, { status: 404 });
    // two formats (16-Dec-26): ?format=pictorial = materials and spec parameters only; default = with dimensions
    let body = r.content as string;
    try { const both = JSON.parse(body); body = sp.get("format") === "pictorial" ? both.pictorial : both.dimensioned; } catch { /* a drawing kept before the two formats */ }
    const html = csdPage(body, r.file_name ?? "CSD");
    if (sp.get("pdf")) {
      const name = String(r.file_name ?? "CSD").replace(/\.(svg|html?|pdf)$/i, "") + (sp.get("format") === "pictorial" ? " (materials only)" : "");
      try {
        return new Response(new Uint8Array(await htmlPdf(html)), { headers: { "Content-Type": "application/pdf", "Content-Disposition": attachment(`${name}.pdf`), "Cache-Control": "private, no-store" } });
      } catch (e) {
        console.error("[CSD] PDF:", e);
        return Response.json({ error: "The PDF could not be made. Try again." }, { status: 500 });
      }
    }
    return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8" } });
  }
  if (item && /^\d+$/.test(item)) {
    const line = (await sql.query(`SELECT propose_erp_item, party_item_name FROM enquiry_item WHERE id::text = $1 AND deleted_at IS NULL`, [item])).rows[0];
    if (!line) return Response.json({ error: "Item line not found" }, { status: 404 });
    const last = (await sql.query(`SELECT inputs FROM item_document WHERE item_id::text = $1 AND kind = 'CSD' AND inputs IS NOT NULL ORDER BY id DESC LIMIT 1`, [item])).rows[0];
    return Response.json(csdSpec(splitNameCode(String(line.propose_erp_item ?? line.party_item_name ?? "")).name, last?.inputs ?? {}));
  }
  return Response.json({ error: "Give doc or item" }, { status: 400 });
}

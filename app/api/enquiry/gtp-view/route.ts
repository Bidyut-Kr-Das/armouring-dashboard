import { connection } from "next/server";
import { auth } from "@/auth";
import { attachment, htmlPdf } from "@/lib/cards/pdf";
import { db } from "@/lib/db";
import { ownRefusal } from "@/lib/tender/own";
import { prismaDb } from "@/lib/tender/sql";

// GET /api/enquiry/gtp-view?record=<gtp_docket id>[&item=<ERP code>]: the newest AUTO GTP draft as a readable page (Puja, 16-Dec-26:
// "no link to see what's generated"): every row with its value, unit, source and flag. Read only; no version is taken.
// &format=pdf: the same page as a PDF download, without the Status column (user, 16-Dec-26). next.config.ts traces Chromium for this path.
export const maxDuration = 60;
const esc = (t: unknown) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export async function GET(request: Request) {
  await connection();
  const user = (await auth())?.user;
  if (!user) return Response.json({ error: "Sign in first" }, { status: 401 });
  const sp = new URL(request.url).searchParams, record = sp.get("record") ?? "", item = (sp.get("item") ?? "").trim().toUpperCase(), pdf = sp.get("format") === "pdf";
  const refused = await ownRefusal(prismaDb(db), user, { record });
  if (refused) return refused;
  const r = (await prismaDb(db).query(
    `SELECT d."docketNumber" AS docket, d."utility", d."partyName" AS party, r."result", to_char(r."createdAt", 'DD Mon YYYY HH24:MI') AS at
       FROM gtp_auto_run r JOIN gtp_docket d ON d."id" = r."recordId" WHERE r."recordId" = $1 AND r."status" = 'done' ORDER BY r."createdAt" DESC LIMIT 1`, [record])).rows[0];
  if (!r) return Response.json({ error: "No finished AUTO GTP for this docket yet" }, { status: 404 });
  const res = typeof r.result === "string" ? JSON.parse(r.result) : r.result;
  const items = (Array.isArray(res?.items) ? res.items : []).filter((i: { erpCode?: string }) => !item || String(i.erpCode ?? "").toUpperCase() === item);
  const body = items.map((it: { title?: string; erpCode?: string; flags?: string[]; values?: Record<string, string>[] }) => `
    <h2>${esc(it.title)} <small>${esc(it.erpCode)}</small></h2>
    ${(it.flags ?? []).length ? `<ul class="flags">${(it.flags ?? []).map((f) => `<li>${esc(f)}</li>`).join("")}</ul>` : ""}
    <table><tr><th>Sl</th><th>Particulars</th><th>Unit</th><th>Value</th><th>Source</th>${pdf ? "" : "<th>Status</th>"}</tr>
    ${(it.values ?? []).map((v) => `<tr class="${pdf ? "" : esc(v.status)}"><td>${esc(v.sl)}</td><td>${esc(v.particulars)}</td><td>${esc(v.unit)}</td><td>${esc(v.value) || "<b>blank</b>"}</td>
      <td>${esc(v.sourceType)}${v.sourceRef ? ` - ${esc(v.sourceRef)}` : ""}${v.tenderValue && v.tenderValue !== v.value ? `<br><i>tender: ${esc(v.tenderValue)} (${esc(v.tenderRef)})</i>` : ""}</td>
      ${pdf ? "" : `<td>${esc(v.status)}${v.flag ? `<br>${esc(v.flag)}` : ""}</td>`}</tr>`).join("")}</table>`).join("");
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>AI GTP - ${esc(r.docket)}</title><style>
    body{font-family:Arial,sans-serif;font-size:12px;margin:16px;color:#111} table{border-collapse:collapse;width:100%;margin-bottom:18px}
    td,th{border:1px solid #999;padding:4px 6px;text-align:left;vertical-align:top} th{background:#1f3a8a;color:#fff}
    tr.MISSING td{background:#fff4e5} tr.FLAGGED td{background:#fffbe6} .flags{color:#9a3412} h2 small{color:#666;font-weight:normal}
    </style></head><body>${pdf ? "" : `<p><a href="?${esc(new URLSearchParams({ ...Object.fromEntries(sp), format: "pdf" }))}">Download PDF</a></p>`}<h1>AI GTP (draft) - ${esc(r.docket)}</h1><p>${esc(r.party)} - ${esc(r.utility)}. Made ${esc(r.at)}. Draft for the tech team's check: blank rows have no source and are not guessed.</p>${body || "<p>No item of this ERP code in the draft.</p>"}</body></html>`;
  if (pdf) {
    try {
      return new Response(new Uint8Array(await htmlPdf(html)), { headers: { "Content-Type": "application/pdf", "Content-Disposition": attachment(`AI GTP - ${r.docket}.pdf`), "Cache-Control": "private, no-store" } });
    } catch (e) {
      console.error("[GTP] view PDF:", e);
      return Response.json({ error: "The PDF could not be made. Try again." }, { status: 500 });
    }
  }
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store" } });
}

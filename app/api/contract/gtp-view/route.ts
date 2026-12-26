import { connection } from "next/server";
import { auth } from "@/auth";
import { attachment, htmlPdf } from "@/lib/cards/pdf";
import { db } from "@/lib/db";
import { ownNameOf } from "@/lib/access/own-dockets";
import { contractGtp, isContractRecord } from "@/lib/tender/contract-gtp";
import { formulaOpens, NOT_YOURS } from "@/lib/tender/own";
import { prismaDb } from "@/lib/tender/sql";

// GET /api/contract/gtp-view?record=<contract GTP record>: Link 1 of a contract's GTP (Puja, 18-Dec-26). The GTP with the benefit changes in:
// a change still waiting for a decision is shaded, an accepted one is in, a rejected one is back to the GTP's value. Read only.
// &format=pdf: the copy for the client: no shading, no notes, only accepted changes (one still waiting keeps the GTP's value).
export const maxDuration = 60;
const esc = (t: unknown) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export async function GET(request: Request) {
  await connection();
  const user = (await auth())?.user;
  if (!user) return Response.json({ error: "Sign in first" }, { status: 401 });
  if (ownNameOf(user.email)) return Response.json({ error: "The contract desk is not open to your login." }, { status: 403 });
  const sp = new URL(request.url).searchParams, record = sp.get("record") ?? "", pdf = sp.get("format") === "pdf";
  if (!(await isContractRecord(prismaDb(db), record))) return Response.json({ error: "Not a contract GTP" }, { status: 404 });
  if (!(await formulaOpens(prismaDb(db), user, "tq-contract-gtp", "gtpRecord", record))) return Response.json({ error: NOT_YOURS }, { status: 403 });
  const g = await contractGtp(prismaDb(db), record, pdf ? "original" : "proposed");
  if (!g) return Response.json({ error: "No finished GTP for this contract yet" }, { status: 404 });
  const body = g.items.map((it) => `
    <h2>${esc(it.title)} <small>${esc(it.erpCode)}</small></h2>
    <table><tr><th class="sl">Sl. No.</th><th>Particulars</th><th class="unit">Unit</th><th>Guaranteed value</th></tr>
    ${it.values.map((v) => `<tr class="${!pdf && v.changed ? (v.waiting ? "waiting" : "accepted") : ""}"><td>${esc(v.sl)}</td><td>${esc(v.particulars)}</td><td>${esc(v.unit)}</td>
      <td>${esc(v.value) || (pdf ? "" : `<span class="blank">blank: no source</span>`)}${!pdf && v.changed ? `<span class="tag">${v.waiting ? "Proposed, waiting for your decision" : "Change accepted"}</span>` : ""}</td></tr>`).join("")}</table>`).join("");
  const changes = `/contract/gtp-changes?record=${encodeURIComponent(record)}`;
  const top = pdf ? "" : `<div class="bar"><a href="?${esc(new URLSearchParams({ record, format: "pdf" }))}">Download PDF for the client</a> <a href="${esc(changes)}">Changes and benefits</a>
    <span>${g.waiting ? `${g.waiting} ${g.waiting === 1 ? "change waits" : "changes wait"} for your decision: shaded below. Until decided, the PDF keeps the GTP's value there.` : "Every change is decided: the PDF is ready to send."}</span></div>`;
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>GTP - Contract ${esc(g.contract)}</title><style>
    body{font-family:Arial,sans-serif;font-size:12px;margin:16px;color:#111} table{border-collapse:collapse;width:100%;margin-bottom:18px}
    td,th{border:1px solid #999;padding:4px 6px;text-align:left;vertical-align:top} th{background:#1f3a8a;color:#fff} th.sl{width:56px} th.unit{width:70px}
    tr.waiting td{background:#fff3bf} tr.accepted td{background:#e6f4ea} .tag{display:block;font-size:10px;color:#7c5e00;margin-top:2px} tr.accepted .tag{color:#1e6b34}
    .blank{color:#888} h1{font-size:16px;margin:0 0 4px} h2{font-size:13px;margin:14px 0 6px} h2 small{color:#666;font-weight:normal} .head td{border:none;padding:1px 8px 1px 0}
    .bar{display:flex;gap:14px;align-items:center;flex-wrap:wrap;margin-bottom:12px;padding:8px;border:1px solid #ddd;border-radius:6px;background:#f7f7f7} .bar a{color:#1f3a8a;font-weight:bold}
    </style></head><body>${top}<h1>Laser Power &amp; Infra Limited</h1><p><b>Guaranteed Technical Particulars</b></p>
    <table class="head"><tr><td>Contract No.</td><td><b>${esc(g.contract)}</b></td></tr><tr><td>Party</td><td>${esc(g.party)}</td></tr>${g.utility ? `<tr><td>Utility</td><td>${esc(g.utility)}</td></tr>` : ""}<tr><td>Date</td><td>${esc(g.at)}</td></tr></table>
    ${body || "<p>No item in this GTP.</p>"}</body></html>`;
  if (pdf) {
    try {
      return new Response(new Uint8Array(await htmlPdf(html)), { headers: { "Content-Type": "application/pdf", "Content-Disposition": attachment(`GTP - Contract ${g.contract.replace(/[^A-Za-z0-9 ._-]/g, "-")}.pdf`), "Cache-Control": "private, no-store" } });
    } catch (e) {
      console.error("[ContractGtp] PDF:", e);
      return Response.json({ error: "The PDF could not be made. Try again." }, { status: 500 });
    }
  }
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store" } });
}

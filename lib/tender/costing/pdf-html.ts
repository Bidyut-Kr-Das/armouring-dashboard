// One costing run as a readable page for its PDF (user, 16-Dec-26). The Google Sheet is over 100 columns wide and cannot be read on
// paper, so this has the same figures as the Excel (app/api/costing-run/[runId]/xlsx): price per line, warnings, RM detail, offer basis.
import { DRAFT_BANNER, type CostingRunView } from "./run.ts";

const esc = (t: unknown) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const num = (v: string | null | undefined, digits = 2) => (v == null || v === "" ? "-" : Number(v).toLocaleString("en-IN", { maximumFractionDigits: digits }));
const table = (head: string[], rows: unknown[][]) =>
  `<table><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>`;

export function costingPdfHtml(run: CostingRunView): string {
  const warnings = run.items.flatMap((it) => it.warnings.map((w) => [it.it_code, w]));
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>AI costing - ${esc(run.docket_no)}</title><style>
    @page{size:A4 landscape;margin:10mm} body{font-family:Arial,sans-serif;font-size:10px;color:#111;margin:0} h1{font-size:16px} h2{font-size:12px;break-after:avoid}
    table{border-collapse:collapse;width:100%;margin-bottom:14px} td,th{border:1px solid #999;padding:3px 5px;text-align:left;vertical-align:top;overflow-wrap:anywhere} th{background:#1f3a8a;color:#fff;overflow-wrap:normal} td:first-child{white-space:nowrap} tr{break-inside:avoid}
    </style></head><body><h1>AI costing (draft) - ${esc(run.docket_no)}, Rev ${esc(run.revision)}</h1><p><b>${esc(DRAFT_BANNER)}</b></p>
    <p>Made ${esc(run.created_at)}. RM rates: ${esc(run.rm_rate_policy)}${run.rm_base_date ? ` as of ${esc(run.rm_base_date)}` : ""}.</p>
    <h2>Price per line (Rs)</h2>${table(["Item", "ERP item", "Qty", "Unit", "RM cost", "Drum", "Freight", "Ex-works", "Price ex GST", "GST", "Price incl GST"],
      run.items.map((it) => [it.it_code, it.erp_item, num(it.qty, 3), it.unit, num(it.rm_cost), num(it.drum_cost), num(it.freight), num(it.ex_works), num(it.price_ex_gst), num(it.gst), num(it.price_incl_gst)]))}
    <h2>Offer basis and PV</h2>${table(["Item", "Offer basis", "Base date", "PV formula", "PV terms", "Ceiling %"],
      run.items.map((it) => [it.it_code, it.offer_basis ?? (it.rm_rate_policy === "PV" ? "VARIABLE" : "FIRM"), it.rm_base_date, it.pv_formula, it.pv_terms, it.pv_ceiling_pct]))}
    ${warnings.length ? `<h2>Warnings</h2>${table(["Item", "Warning"], warnings)}` : ""}
    ${run.items.map((it) => `<h2>RM detail: ${esc(it.it_code)} ${esc(it.erp_item)}</h2>${table(["RM", "Consumption", "Unit", "Rate", "Rate date", "Amount", "Source"],
      it.rm.map((r) => [r.rm_name, num(r.consumption, 4), r.unit, num(r.rate), r.rate_date, num(r.amount), [r.consumption_source, r.source_ref].filter(Boolean).join(" - ")]))}`).join("")}
    </body></html>`;
}

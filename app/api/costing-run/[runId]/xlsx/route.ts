// Ported from laser-tender app/api/costing-run/[runId]/xlsx/route.ts (eeec942): workbook of one draft run – SUMMARY (warnings),
// COSTING (the costing template's layout, live formulas, lib/tender/costing/sheet.ts), RM DETAIL (sources).
import * as XLSX from "xlsx";
import { auth } from "@/auth";
import { can } from "@/lib/access/roles";
import { db } from "@/lib/db";
import { ownRefusal } from "@/lib/tender/own";
import { prismaDb } from "@/lib/tender/costing/prisma-db";
import { readCostingRuns, DRAFT_BANNER } from "@/lib/tender/costing/run";
import { costingSheet } from "@/lib/tender/costing/sheet";

const n = (v: string | null) => (v == null ? "" : Number(v));

export async function GET(_request: Request, { params }: { params: Promise<{ runId: string }> }) {
  // costing sheets are restricted documents: the roles that may view costing (laser-tender: signed-in users)
  const user = (await auth())?.user;
  if (!user) return Response.json({ error: "Sign in required" }, { status: 401 });
  if (!can(user, "view.costing")) return Response.json({ error: "Not allowed" }, { status: 403 });
  const { runId } = await params;
  if (!/^\d+$/.test(runId)) return Response.json({ error: "Invalid run id" }, { status: 400 });
  const refused = await ownRefusal(prismaDb(db), user, { run: runId });
  if (refused) return refused;

  let run;
  try {
    [run] = await readCostingRuns(prismaDb(db), "id", runId);
  } catch (err) {
    console.error("[CostingRunXlsx] DB lookup failed:", err);
    return Response.json({ error: "Database lookup failed" }, { status: 500 });
  }
  if (!run) return Response.json({ error: "Costing run not found" }, { status: 404 });

  const sheet = costingSheet(run);
  const summary = [
    [DRAFT_BANNER],
    ["Note", "COSTING follows the costing template (TM26Y-00549, AUTO CALCULATION SHEET (2)) with live formulas: edit a %, a rate in row 3 or the freight per km and it recalculates. RM columns are this docket's BOM RMs."],
    ["Docket", run.docket_no], ["Revision", run.revision], ["Status", run.status],
    ["RM rate policy", run.rm_rate_policy], ["RM base date", run.rm_base_date ?? ""],
    ["Created by", run.created_by ?? ""], ["Created at", run.created_at],
    [],
    ["Item", "Warning"],
    ...run.items.flatMap(it => it.warnings.map(w => [it.it_code, w])),
    ...sheet.warnings.map(w => ["COSTING", w]),
  ];
  const rm = [
    ["Item", "RM", "Consumption", "Unit", "Rate", "Rate date", "Amount", "Consumption source", "Source ref", "Formula"],
    ...run.items.flatMap(it => it.rm.map(r => [it.it_code, r.rm_name, n(r.consumption), r.unit ?? "", n(r.rate), r.rate_date ?? "", n(r.amount),
      r.consumption_source, r.source_ref ?? "", r.formula ?? ""])),
  ];

  // Firm / variable per line and the PV clause in separate columns (Puja, 15-Dec-26).
  const pv = [
    ["Item", "ERP item", "Offer basis", "Rates taken", "Base date", "Base date source", "PV formula", "PV terms", "Index rule (days code)", "Ceiling"],
    ...run.items.map(it => [it.it_code, it.erp_item ?? "", it.offer_basis ?? (it.rm_rate_policy === "PV" ? "VARIABLE" : "FIRM"),
      it.rm_rate_policy === "PV" ? (it.rm_base_date ? `DAILY RM RATES on ${it.rm_base_date} (base rate)` : "today (base date awaited)") : "today",
      it.rm_base_date ?? "", it.base_date_source ?? "", it.pv_formula ?? "", it.pv_terms ?? "", it.pv_index_rule ?? "", it.pv_ceiling_pct == null ? "" : Number(it.pv_ceiling_pct)]),
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(summary), "SUMMARY");
  XLSX.utils.book_append_sheet(wb, sheet.ws, "COSTING");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rm), "RM DETAIL");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(pv), "OFFER BASIS AND PV");
  const buffer: Buffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });

  const fileName = `${run.docket_no}_Costing_DRAFT_rev${run.revision}.xlsx`;
  return new Response(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}`,
      "Cache-Control": "no-store",
    },
  });
}

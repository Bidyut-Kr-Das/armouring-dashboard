// The laser-tender tables for PGlite tests (as laser-tender sync/env.ts:36 schemaSql): our copies of its migrations.
import fs from "node:fs";
import path from "node:path";

const MIGRATIONS = ["20261211120000_laser_tender_enquiry", "20261212100000_laser_tender_price_draft_costing_input", "20261214180000_gtp", "20261214210000_gtp_compare", "20261214120000_tender_assignee", "20261215130000_enquiry_followup", "20261215160000_app_docket_series", "20261215170000_pv_line_terms", "20261215180000_item_documents", "20261215200000_enquiry_followup_no_response", "20261215210000_pending_run", "20261215220000_status_suggestion", "20261215230000_offer_basis_firm", "20261215240000_costing_compare", "20261215250000_costing_drive_sheet", "20261215260000_csd_generator", "20261216090000_drum_ga_template", "20261216120000_drawing_library", "20261216170000_whatsapp_log", "20261216160000_master_contact", "20261217100000_followup_call_back", "20261218200000_party_contact", "20261222090000_csd_manager", "20261223120000_sales_contact_no", "20261224100000_enquiry_part"];

export function schemaSql(): string {
  return MIGRATIONS.map((d) => fs.readFileSync(path.join(process.cwd(), "prisma", "migrations", d, "migration.sql"), "utf8")).join("\n");
}

// The tender sources on the Connectors page (Kharagpur's database holds the tender tables): each with its last good sync (sync_log, sync_state).
import type { PrismaClient } from "../../generated/prisma/client.ts";
import { SMARTSHEETS } from "./smartsheet.ts";
import { GOOGLE_SHEETS } from "./gsheets.ts";
import { ERP_TABLES, erpJob } from "./logistics.ts";
import { SUPPLY_JOB } from "./supply-history.ts";

/** Rows for the connectors table (code, name, href, use, at). A Google sheet counts as synced at its newest good tab. */
export async function tenderConnectorRows(db: Pick<PrismaClient, "$queryRaw">) {
  // sync_state too: the mail feed records its runs only there
  const last = await db.$queryRaw<{ job: string; at: Date }[]>`
    SELECT job, max(finished_at) AS at FROM sync_log WHERE ok GROUP BY job
    UNION ALL SELECT job, last_success_at FROM sync_state WHERE last_success_at IS NOT NULL`;
  const at = (match: (job: string) => boolean) =>
    last.filter((r) => match(r.job)).reduce<Date | null>((m, r) => (!m || r.at > m ? r.at : m), null)?.toISOString() ?? null;
  const sfg = process.env.SFG_DATA_API_URL ?? "#";
  // The tender desk's workers and callers log each call as an actor in activity_logs (lib/tenderexec/activity-logger.ts).
  const acted = await db.$queryRaw<{ who: string; at: Date }[]>`SELECT "userName" AS who, max("createdAt") AS at FROM activity_logs WHERE "userName" IS NOT NULL GROUP BY 1`;
  const actedAt = (...who: string[]) => acted.filter((r) => who.includes(r.who)).reduce<Date | null>((m, r) => (!m || r.at > m ? r.at : m), null)?.toISOString() ?? null;
  return [
    ...SMARTSHEETS.map((s) => ({ code: "Smartsheet", name: s.name, href: "https://app.smartsheet.com/", use: s.kind === "sales_enquiry" ? "Tender enquiries (enquiry, SmartsheetTender)" : `Enquiry items, ${s.itemList}`, at: at((j) => j === `smartsheet:${s.key}`) })),
    ...GOOGLE_SHEETS.filter((s) => !s.oneTime).map((s) => ({
      code: `Tender sheet ${s.key}`,
      name: s.tabs.map((t) => t.name).join(", "),
      href: `https://docs.google.com/spreadsheets/d/${s.spreadsheetId}/edit`,
      use: "Tender: rates, BOM, drums, freight, PV, ERP dumps, trucks, cars (sheet_snapshot)",
      at: at((j) => j.startsWith(`gsheets:${s.key}:`)),
    })),
    ...ERP_TABLES.map((t) => ({ code: "SFG logistics", name: t, href: sfg, use: "Tender logistics pages (erp_snapshot)", at: at((j) => j === erpJob(t)) })),
    { code: "Tender executive DB", name: "Supply history and performance certificates", href: "#", use: "Supply history (LAN database)", at: at((j) => j === SUPPLY_JOB) },
    ...TENDER_DESK_CONNECTORS.map(({ who, ...c }) => ({ ...c, at: who ? actedAt(...who) : null })),
    { code: "Enquiry mail feed", name: "Email Dashboard feed", href: process.env.EMAIL_DASHBOARD_URL || "#", use: "Enquiry mails linked or made PENDING enquiries", at: at((j) => j === "mail:enquiries") },
  ];
}

// The tender executive dashboard's connectors, moved to /api/tender-desk (docs/tender-desk.md). `who`: its activity_logs actor.
const W = "/api/tender-desk/webhook/";
const TENDER_DESK_CONNECTORS: { code: string; name: string; href: string; use: string; who?: string[] }[] = [
  { code: "RabbitMQ", name: "Queue agent:relevance", href: "#", use: `Tender desk: AI relevance check (also feedback jobs); answers on ${W}ai-relevance`, who: ["Relevance Agent"] },
  { code: "RabbitMQ", name: "Queue automation-v2:tasks", href: "#", use: `Tender desk: tender file download; answers on ${W}automation`, who: ["Automation Agent"] },
  { code: "RabbitMQ", name: "Queue automation-v2:parsing", href: "#", use: `Tender desk: tender file parsing; answers on ${W}parsing`, who: ["Parsing Agent"] },
  { code: "RabbitMQ", name: "Queue agent:ingestion", href: "#", use: `Tender desk: knowledge ingestion; answers on ${W}ingestion`, who: ["Ingestion Agent"] },
  { code: "RabbitMQ", name: "Queue agent:intelligence", href: "#", use: `Tender desk: agent report; answers on ${W}intelligence`, who: ["Intelligence Agent"] },
  { code: "RabbitMQ", name: "Queue automation-v2:sync", href: "#", use: `Tender desk: NIC portal sync; answers on ${W}tenders`, who: ["NicSync Agent"] },
  { code: "RabbitMQ", name: "Queue agent:relevance (feedback jobs)", href: "#", use: `Tender desk: relevance feedback; answers on ${W}feedback`, who: ["Feedback Agent"] },
  { code: "RabbitMQ", name: "Queue agent:performance_cert", href: "#", use: `Tender desk: performance certificates; answers on ${W}performance-certificate`, who: ["Performance Certificate Agent"] },
  { code: "RabbitMQ", name: "notifications exchange (WhatsApp)", href: "#", use: "Tender desk: deadline / result WhatsApp messages, via /api/tender-desk/notification/[type]", who: ["WhatsApp Notifications"] },
  { code: "RabbitMQ", name: "Queue automation-v2:parsing (costing sheets)", href: "#", use: "Costing sheet parsing (laser-tender): POST /api/jobs/costing-parse sends each unparsed costing link; answers on /api/costing/parsed" },
  { code: "Webhook", name: "TenderTiger / Tender247 results", href: "#", use: `Tender desk: tender results; posted to ${W}result`, who: ["Result Agent"] },
  { code: "n8n", name: "Tender, RA, EMD, certificate mail webhooks", href: process.env.N8N_WEBHOOK_URL || "#", use: "Tender desk: new-tender, reverse-auction, EMD and certificate mails (N8N_*)" },
  { code: "Evolution API", name: "WhatsApp (Evolution)", href: process.env.EVOLUTION_API_BASE_URL || "#", use: "Tender desk: EVOLUTION_* keys copied; no tender desk code calls it (its WhatsApp goes through the RabbitMQ notifications exchange)" },
  { code: "Smartsheet", name: "Tender executive sheets (dockets, costing, quotation, LC)", href: "https://app.smartsheet.com/", use: "Tender desk: /api/tender-desk/sync-dockets, sync-costing-smartsheet, sync-quotation" },
  { code: "Google Sheets / Drive", name: "Tender sheets, contract dump, Drive folders", href: process.env.GOOGLE_SPREADSHEET_ID ? `https://docs.google.com/spreadsheets/d/${process.env.GOOGLE_SPREADSHEET_ID}/edit` : "#", use: "Tender desk: /api/tender-desk/sync-to-merged, sync-cont-dump, tender files on Drive" },
  { code: "S3", name: process.env.S3_BUCKET_NAME || "S3 bucket", href: process.env.S3_ENDPOINT || "#", use: "Tender desk: tender and supply documents (S3_*, AWS_*)" },
  { code: "BOM API", name: "BOM options", href: process.env.BOM_API_URL || "#", use: "Tender desk: bom-options. sync-bom DEPRECATED (18-Dec-26): the BOM API is office-LAN only, the hosted app cannot reach it" },
  { code: "Network share", name: "Costing, indexer, supply and type-test folders", href: "#", use: "Tender desk: files on the office LAN (COSTING_FILE_NETWORK_PATH, INDEXER_NETWORK_PATH, SUPPLY_NETWORK_PATH, TYPE_TEST_FILES_PATH)" },
  { code: "External API", name: "GTP and tender data for other apps", href: "#", use: "Tender desk: /api/tender-desk/external, external/gtp (EXTERNAL_API_KEY)" },
];

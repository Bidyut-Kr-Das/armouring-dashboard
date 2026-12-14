import { Prisma } from "../generated/prisma/client.ts";
import { DEFAULT_RULES, MARKETING_RULES_KEY, type RuleKey } from "../marketing/rules.ts";
import { PRE_BID_STAGES } from "../marketing/stages.ts";
import type { ColumnDef, SqlTableDef, TableScope } from "./defs.ts";

// The Marketing module's lists (MD mail 14-Dec-26, docs/marketing/03-Developer-Guide.md §2, §10). Registered in TABLES
// (defs.ts) by one spread. Company level and commercial: signed-in readers only (roles: []). The guide's GET endpoints
// (/api/marketing/tenders, /certificates, /followup, /bg-emd) are these tables at /api/tables/<name>.
// Tables: migrations 2026121413…_marketing*; performance_certificates and "SupplyHistory" are the laser-tender copies.

const text = (key: string, label: string, o: Partial<ColumnDef> = {}): ColumnDef => ({ key, label, kind: "text", search: true, ...o });
const num = (key: string, label: string, format: ColumnDef["format"] = "plain"): ColumnDef => ({ key, label, kind: "number", format });
const dayCol = (key: string, label: string): ColumnDef => ({ key, label, kind: "day" });
const hiddenId: ColumnDef = { key: "id", label: "id", kind: "text", hidden: true };
const def = (d: Omit<SqlTableDef, "roles" | "defaultSize">): SqlTableDef => ({ defaultSize: 25, roles: [], ...d });

/** R5: a threshold as SQL, read from settings on every query (so a change needs no deploy), else the guide's default. */
export const rule = (key: RuleKey) => Prisma.sql`coalesce((SELECT (value->>${key}::text)::numeric FROM settings WHERE key = ${MARKETING_RULES_KEY}), ${DEFAULT_RULES[key]})`;
/** Today in India. A page passes it as the table's key (so the cached first page turns over at midnight IST); else the database clock. */
export const today = ({ key }: TableScope) => (key && /^\d{4}-\d{2}-\d{2}$/.test(key) ? Prisma.sql`${key}::date` : Prisma.sql`(now() AT TIME ZONE 'Asia/Kolkata')::date`);
const day = (col: string) => Prisma.raw(`to_char(${col}, 'YYYY-MM-DD')`);
const stamp = (col: string) => Prisma.raw(`to_char(${col} AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI')`);
const GMAIL = "https://mail.google.com/mail/u/0/#all/";
const preBid = Prisma.join([...PRE_BID_STAGES]);

export const DUE_TONES = { Red: "critical", Amber: "warning", OK: "good" } as const;
const FIT_TONES = { Fit: "good", Gap: "warning", "Not fit": "critical", "Not checked": "neutral" } as const;

/** §5.1: days left = last submission date − today (IST), while the bid is not in yet; red / amber by the rules. */
const tenderList = (name: string, title: string, exportOnly: boolean): SqlTableDef =>
  def({
    name,
    title,
    source: (scope) => Prisma.sql`(
      SELECT x.*, CASE WHEN x."daysLeft" IS NULL THEN NULL WHEN x."daysLeft" <= ${rule("days_left_red")} THEN 'Red'
                       WHEN x."daysLeft" <= ${rule("days_left_amber")} THEN 'Amber' ELSE 'OK' END AS "due"
      FROM (SELECT id::text AS "id", tender_ref AS "tenderRef", source AS "source",
                   CASE WHEN source = 'Export' OR country <> 'India' THEN 'Export' ELSE 'Domestic' END AS "market",
                   nit_no AS "nitNo", client_name AS "client", work_description AS "work", product_group AS "productGroup",
                   quantity::float8 AS "quantity", unit AS "unit", country AS "country", funding AS "funding", export_fit AS "exportFit",
                   ${day("last_submission_date")} AS "lastDate",
                   CASE WHEN stage IN (${preBid}) THEN last_submission_date - ${today(scope)} END AS "daysLeft",
                   stage AS "stage", fit_result AS "fit", emd_amount::float8 AS "emd", currency AS "currency", owner AS "owner"
            FROM mkt_tender) x
      ${exportOnly ? Prisma.sql`WHERE x."market" = 'Export'` : Prisma.empty}) t`,
    columns: [
      hiddenId,
      text("tenderRef", "Tender ref"),
      text("source", "Source", { search: false }),
      ...(exportOnly ? [] : [text("market", "Domestic / export", { search: false })]),
      text("client", "Client"),
      text("nitNo", "Tender / NIT no."),
      text("work", "Work / item"),
      text("productGroup", "Product", { search: false }),
      num("quantity", "Qty"),
      text("unit", "Unit", { search: false }),
      text("country", "Country"),
      ...(exportOnly ? [text("funding", "Funding"), text("exportFit", "Fit", { search: false, tones: { High: "good", Medium: "warning", Low: "neutral", Check: "accent" } })] : []),
      dayCol("lastDate", "Last date"),
      num("daysLeft", "Days left", "int"),
      text("due", "Due", { search: false, tones: DUE_TONES }),
      text("stage", "Stage", { search: false }),
      text("fit", "QR fit", { search: false, tones: FIT_TONES }),
      num("emd", "EMD"),
      text("currency", "Currency", { search: false }),
      text("owner", "Owner"),
    ],
    defaultOrder: Prisma.sql`"daysLeft" ASC NULLS LAST, "lastDate" DESC NULLS LAST`,
    defaultSort: null,
    tiebreak: Prisma.sql`"id" ASC`,
  });

export const MARKETING_TABLES = {
  "mkt-tenders": tenderList("mkt-tenders", "Tenders", false),
  "mkt-export": tenderList("mkt-export", "Live export tenders", true),
  "mkt-export-buyers": def({
    name: "mkt-export-buyers",
    title: "Repeat buyers (watchlist)",
    source: () => Prisma.sql`(SELECT id::text AS "id", country AS "country", utility AS "utility", last_purchase AS "lastPurchase", last_tender_status AS "lastTenderStatus",
      register_status AS "registerStatus", note AS "note", link AS "link" FROM mkt_export_buyer) t`,
    columns: [hiddenId, text("country", "Country"), text("utility", "Utility"), text("lastPurchase", "Last purchase"), text("lastTenderStatus", "Last tender status"),
      text("registerStatus", "Registration status"), text("note", "Note"), text("link", "Link", { search: false })],
    defaultOrder: Prisma.sql`"country" ASC, "utility" ASC`,
    defaultSort: null,
    tiebreak: Prisma.sql`"id" ASC`,
  }),
  // §3.5: the certificates on record (tender executive database copy) with their source and verification (R7).
  "mkt-certificates": def({
    name: "mkt-certificates",
    title: "Performance certificates",
    source: () => Prisma.sql`(
      SELECT p.id AS "id", p.serial AS "serial", p."certificateName" AS "certificate", p."partyName" AS "party", p."utilityOrClient" AS "utilityOrClient",
             p."itemSchedule" AS "itemSchedule", to_char(p."issueDate" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS "issueDate",
             coalesce(v.verification_status, 'Received') AS "status", v.verified_by AS "verifiedBy", ${day("v.verified_on")} AS "verifiedOn",
             v.verification_method AS "method", v.received_via AS "receivedVia", v.issuer_name AS "issuer",
             CASE WHEN v.source_mail_id <> '' THEN ${GMAIL} || v.source_mail_id END AS "mail"
      FROM performance_certificates p LEFT JOIN mkt_cert_verification v ON v.certificate_id = p.id) t`,
    columns: [hiddenId, num("serial", "Serial", "int"), text("certificate", "Certificate"), text("party", "Customer"), text("utilityOrClient", "Utility / client"),
      text("itemSchedule", "Product (item schedule)"), dayCol("issueDate", "Issue date"),
      text("status", "Verification", { search: false, tones: { Verified: "good", "Verification sent": "warning", Received: "neutral", Rejected: "critical" } }),
      text("verifiedBy", "Verified by"), dayCol("verifiedOn", "Verified on"), text("method", "How verified"), text("receivedVia", "Received via", { search: false }),
      text("issuer", "Issued by"), text("mail", "Mail", { search: false })],
    defaultOrder: Prisma.sql`"serial" ASC`,
    defaultSort: { key: "serial", dir: "asc" },
    tiebreak: Prisma.sql`"serial" ASC`,
  }),
  // §3.6: the collection drive. Reminder due: asked, and certificate_reminder_days gone since the request or the last reminder.
  "mkt-cert-requests": def({
    name: "mkt-cert-requests",
    title: "Certificate collection drive",
    source: (scope) => Prisma.sql`(
      SELECT id::text AS "id", party_name AS "party", party_ref_no AS "partyRefNo", item_schedule AS "itemSchedule", customer_contact AS "contact", status AS "status",
             ${day("requested_on")} AS "requestedOn", reminder_count AS "reminders", ${day("last_reminder_on")} AS "lastReminderOn",
             (status IN ('Requested', 'Reminder sent') AND coalesce(last_reminder_on, requested_on) + ${rule("certificate_reminder_days")}::int <= ${today(scope)}) AS "reminderDue",
             owner AS "owner", CASE WHEN request_mail_id <> '' THEN ${GMAIL} || request_mail_id END AS "mail"
      FROM mkt_cert_request) t`,
    columns: [hiddenId, text("party", "Customer"), text("partyRefNo", "PO / party ref no."), text("itemSchedule", "Product (item schedule)"), text("contact", "Customer contact"),
      text("status", "Status", { search: false, tones: { Received: "good", Requested: "accent", "Reminder sent": "warning", Refused: "critical", "Not reachable": "critical", "To request": "neutral" } }),
      dayCol("requestedOn", "Requested on"), num("reminders", "Reminders", "int"), dayCol("lastReminderOn", "Last reminder"),
      { key: "reminderDue", label: "Reminder due", kind: "bool" }, text("owner", "Owner"), text("mail", "Request mail", { search: false })],
    defaultOrder: Prisma.sql`"reminderDue" DESC, "party" ASC`,
    defaultSort: null,
    tiebreak: Prisma.sql`"id" ASC`,
  }),
  // §3.15: replaces the Management Action Tracker tab of the Tender Tracking Management Report.
  "mkt-actions": def({
    name: "mkt-actions",
    title: "Management Action Tracker",
    source: () => Prisma.sql`(SELECT id::text AS "id", area AS "area", action AS "action", owner AS "owner", amount_or_count AS "amountOrCount", age_trigger AS "ageTrigger",
      next_action AS "nextAction", ${day("due_date")} AS "dueDate", status AS "status", management_note AS "managementNote" FROM mkt_action) t`,
    columns: [hiddenId, text("area", "Area", { search: false }), text("action", "Action"), text("owner", "Owner"), text("amountOrCount", "Amount / count"), text("ageTrigger", "Age trigger"),
      text("nextAction", "Next action"), dayCol("dueDate", "Due date"),
      text("status", "Status", { search: false, tones: { Pending: "warning", "In progress": "accent", Completed: "good", "On hold": "neutral" } }), text("managementNote", "Management note")],
    defaultOrder: Prisma.sql`"dueDate" ASC NULLS LAST`,
    defaultSort: { key: "dueDate", dir: "asc" },
    tiebreak: Prisma.sql`"id" ASC`,
  }),
  // One tender's history (R8) and the mails that moved it (R6); key = the tender's id.
  "mkt-tender-history": def({
    name: "mkt-tender-history",
    title: "History",
    source: ({ key }) => Prisma.sql`(
      SELECT a.id::text AS "id", ${stamp("a.at")} AS "at", a.actor AS "who", a.action AS "action",
             CASE WHEN a.action = 'TRANSITION' THEN (a.changes#>>'{stage,old}') || ' → ' || (a.changes#>>'{stage,new}')
                  ELSE (SELECT string_agg(e.key || ': ' || coalesce(e.value->>'old', '–') || ' → ' || coalesce(e.value->>'new', '–'), '; ') FROM jsonb_each(a.changes) e WHERE jsonb_typeof(e.value) = 'object') END AS "what",
             a.changes->>'note' AS "note", CASE WHEN a.changes->>'mail_id' <> '' THEN ${GMAIL} || (a.changes->>'mail_id') END AS "mail"
      FROM audit_log a
      WHERE (a.table_name = 'mkt_tender' AND a.pk = ${key ?? ""})
         OR (a.table_name = 'mkt_bid_decision' AND a.pk IN (SELECT id::text FROM mkt_bid_decision WHERE tender_id::text = ${key ?? ""}))
         OR (a.table_name = 'mkt_tender_cert' AND a.pk LIKE ${`${(key ?? "").replace(/[\\%_]/g, "\\$&")}/%`})) t`,
    columns: [hiddenId, { key: "at", label: "When", kind: "time" }, text("who", "Who"), text("action", "Action", { search: false }), text("what", "What changed"), text("note", "Note"),
      text("mail", "Mail", { search: false })],
    defaultOrder: Prisma.sql`"at" DESC`,
    defaultSort: { key: "at", dir: "desc" },
    tiebreak: Prisma.sql`"id" DESC`,
  }),
  // Certificates going with one bid (R7: only verified ones get here); key = the tender's id.
  "mkt-tender-certs": def({
    name: "mkt-tender-certs",
    title: "Certificates with this bid",
    source: ({ key }) => Prisma.sql`(
      SELECT p.serial AS "serial", p."certificateName" AS "certificate", p."partyName" AS "party", p."itemSchedule" AS "itemSchedule", v.verified_by AS "verifiedBy",
             ${day("v.verified_on")} AS "verifiedOn", c.attached_by AS "attachedBy", ${stamp("c.attached_at")} AS "attachedAt"
      FROM mkt_tender_cert c JOIN performance_certificates p ON p.id = c.certificate_id LEFT JOIN mkt_cert_verification v ON v.certificate_id = c.certificate_id
      WHERE c.tender_id::text = ${key ?? ""}) t`,
    columns: [num("serial", "Serial", "int"), text("certificate", "Certificate"), text("party", "Customer"), text("itemSchedule", "Product (item schedule)"), text("verifiedBy", "Verified by"),
      dayCol("verifiedOn", "Verified on"), text("attachedBy", "Attached by"), { key: "attachedAt", label: "Attached", kind: "time" }],
    defaultOrder: Prisma.sql`"serial" ASC`,
    defaultSort: { key: "serial", dir: "asc" },
    tiebreak: Prisma.sql`"serial" ASC`,
  }),
} satisfies Record<string, SqlTableDef>;

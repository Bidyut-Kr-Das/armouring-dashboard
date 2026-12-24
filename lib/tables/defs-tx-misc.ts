import { Prisma } from "../generated/prisma/client.ts";
import type { ColumnDef, SqlTableDef, TableDef, TableScope } from "./defs.ts";
import { CVA, docketKey } from "./defs-tx-tenders.ts";

// Tender desk (lib/tender-desk/pages.ts): see lib/tables/defs-tx.ts. These are Find > AI analysis and Railways, Results, and the
// Settings tabs, ported from the Tender Executive Dashboard's v2 / v3 views (components/v2/{ai-analysis,railways,items,sop,activity,
// admin/*}, components/v3/results). Pages: app/tender-desk/_misc, app/tender-desk/_tabs/{results,settings}.tsx. Their timestamps are
// TIMESTAMP(3) holding UTC (Prisma's default), so a day or time in India is `ist(...)`.

const text = (key: string, label: string, o: Partial<ColumnDef> = {}): ColumnDef => ({ key, label, kind: "text", ...o });
const dayCol = (key: string, label: string, o: Partial<ColumnDef> = {}): ColumnDef => ({ key, label, kind: "day", ...o });
const yesNo = (key: string, label: string, o: Partial<ColumnDef> = {}): ColumnDef => ({ key, label, kind: "bool", ...o });
const hiddenId: ColumnDef = { key: "id", label: "id", kind: "text", hidden: true };
const def = (d: Omit<SqlTableDef, "roles" | "defaultSize"> & Partial<Pick<SqlTableDef, "roles" | "defaultSize">>): SqlTableDef => ({ defaultSize: 25, roles: [], ...d });
const ist = (col: string, fmt: string) => Prisma.raw(`to_char((${col} AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Kolkata', '${fmt}')`);
const YES_NO = ["true", "false"] as const;

// ------------------------------------------------------------------ AI analysis (components/v2/ai-analysis/view.tsx)
/** lib/tenderexec/tender-lifecycle.ts TENDER_LIFECYCLE_STATUS in words, as the source's statusLabel(). */
export const LIFECYCLE_WORDS: Record<string, string> = {
  NEW: "Not started",
  RELEVANCE_QUEUED: "Waiting for Relevance",
  RELEVANCE_REJECTED: "Rejected as not relevant",
  RELEVANCE_FAILED: "Failed at Relevance",
  AUTOMATION_QUEUED: "Waiting for Documents",
  AUTOMATION_FAILED: "Failed at Documents",
  INGESTION_QUEUED: "Waiting for Ingestion",
  INGESTION_FAILED: "Failed at Ingestion",
  INTELLIGENCE_QUEUED: "Waiting for Report",
  INTELLIGENCE_FAILED: "Failed at Report",
  COMPLETED: "Completed",
};
const words = Object.values(LIFECYCLE_WORDS);
const LIFECYCLE_SQL = Prisma.raw(
  `CASE coalesce("lifecycleStatus", 'NEW') ${Object.entries(LIFECYCLE_WORDS).map(([k, v]) => `WHEN '${k}' THEN '${v}'`).join(" ")} ELSE "lifecycleStatus" END`,
);
const LIFECYCLE_TONES = Object.fromEntries(
  words.map((w) => [w, w.startsWith("Failed") ? "critical" : w.startsWith("Waiting") ? "accent" : w === "Completed" ? "good" : "neutral"] as const),
);
const lifecycleStat = (label: string, pick: (w: string) => boolean) => {
  const values = words.filter(pick);
  return { label, sql: Prisma.sql`count(*) FILTER (WHERE "status" IN (${Prisma.join(values)}))`, filter: { key: "status", values } };
};

// ------------------------------------------------------------------ Results (components/v3/results/view.tsx)
// lib/tenderexec/tender-query.ts: post participation = APM yes and participated; "bid opened" = technicalOpen; L1 = rank "1" or "L1".
const OPENED = ["AWARDED", "FINANCIAL EVALUATION", "TENDER CANCELLED", "TECHNICAL BID OPENED", "DISQUALIFIED"];
export const CURRENT_STATUS_OPTIONS = ["AWARDED", "FINANCIAL EVALUATION", "TENDER CANCELLED", "TECHNICAL BID OPENED", "NOT EVALUATED", "DISQUALIFIED"] as const;
export const NEXT_ACTIONS = ["UPDATE_FROM_AB_LETTER", "BG_REFUND_LETTER_TO_BE_SENT", "FOLLOW_UP_FOR_FINANCIAL_STATUS", "REVERSE_AUCTION_PENDING", "COUNTER_OFFER_YES", "COUNTER_OFFER_NO", "BID_VALIDITY_NOT_ACCEPTED"] as const;
const RESULT_TONES = { "Result to enter": "warning", "L1, contract pending": "warning", "L1, contract received": "good", "Not L1": "neutral", "Bid not opened": "neutral" } as const;

// ------------------------------------------------------------------ SOP (components/v2/sop/view.tsx)
/** The IST day the SOP ticks are for: the page's ?day= as the table's key, else today in India. */
export const istDayOf = ({ key }: Pick<TableScope, "key">) =>
  key && /^\d{4}-\d{2}-\d{2}$/.test(key) ? key : new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
export const SOP_SOURCES = ["MANUAL", "UPLOAD_EXCEL", "SCRAPE_247", "AI", "DOCUMENT_PARSE", "RA_AUTOMATION", "GOOGLE_SHEET_SYNC", "SYSTEM"] as const;

export const TX_MISC_TABLES = {
  "tx-ai": def({
    name: "tx-ai",
    title: "AI analysis",
    source: () => Prisma.sql`(
      SELECT id::text AS id, "referenceNo", "tenderBrief", ${LIFECYCLE_SQL} AS status,
             ${ist(`"lifecycleUpdatedAt"`, "YYYY-MM-DD")} AS since, ${ist(`"lifecycleUpdatedAt"`, "HH12:MI AM")} AS "sinceTime",
             "lifecycleUpdatedAt" AS "updatedAt", "lifecycleError" AS error
      FROM tender_merged WHERE "deleteRequestedAt" IS NULL) t`,
    columns: [
      text("referenceNo", "Reference no", { copy: true }),
      text("tenderBrief", "Brief", { wrap: true }),
      text("status", "Status", { tones: LIFECYCLE_TONES }),
      dayCol("since", "Since", { note: "sinceTime" }),
      text("sinceTime", "Since (time)", { hidden: true }),
      { key: "updatedAt", label: "Updated", kind: "time", hidden: true },
      text("error", "Error", { wrap: true }),
      hiddenId,
    ],
    stats: [
      lifecycleStat("Not started", (w) => w === "Not started"),
      lifecycleStat("Waiting", (w) => w.startsWith("Waiting")),
      lifecycleStat("Failed", (w) => w.startsWith("Failed")),
      lifecycleStat("Rejected as not relevant", (w) => w.startsWith("Rejected")),
      lifecycleStat("Completed", (w) => w === "Completed"),
    ],
    statsBeside: true,
    // The source lists tenders in the pipeline, latest change first; not started (no change yet) come last.
    defaultOrder: Prisma.sql`"updatedAt" DESC NULLS LAST`,
    defaultSort: null,
    tiebreak: Prisma.sql`"id"::int ASC`,
  }),

  "tx-railways": def({
    name: "tx-railways",
    title: "Railways register",
    source: () => Prisma.sql`(
      SELECT id::text AS id, "financialYear", railway, "tenderNo", "erpTenderNo", "qtnNo", ${ist(`"dueDate"`, "YYYY-MM-DD")} AS "dueDate",
             "erpItemSchedule", "erpCode", item, "qtyInKms", participated, "reverseAuction", "bidOpened", "reverseAuctionDone",
             "comparativeAvailable", "raAnnounced", ${ist(`"raAnnouncedOnDate"`, "YYYY-MM-DD")} AS "raAnnouncedOnDate", "expectedContractStatus"
      FROM "Railways") t`,
    columns: [
      text("financialYear", "Financial year"),
      text("railway", "Railway"),
      text("tenderNo", "Tender no", { copy: true, frozen: true }),
      text("erpTenderNo", "ERP tender no"),
      text("qtnNo", "QTN no"),
      dayCol("dueDate", "Due date", { frozen: true }),
      text("erpItemSchedule", "ERP item schedule"),
      // The source's combobox of item codes (Settings > Master item list); the save checks the code is on that list.
      text("erpCode", "ERP code", { editText: true }),
      text("item", "Item", { wrap: true }),
      { key: "qtyInKms", label: "Qty (km)", kind: "number", format: "plain" },
      text("participated", "Participated"),
      text("reverseAuction", "Reverse auction"),
      text("bidOpened", "Bid opened"),
      text("reverseAuctionDone", "RA done"),
      text("comparativeAvailable", "Comparative available"),
      text("raAnnounced", "RA announced"),
      dayCol("raAnnouncedOnDate", "RA announced on"),
      text("expectedContractStatus", "Expected contract status"),
      hiddenId,
    ],
    defaultOrder: Prisma.sql`"dueDate" DESC NULLS LAST`,
    defaultSort: { key: "dueDate", dir: "desc" },
    tiebreak: Prisma.sql`"id"::int ASC`,
  }),

  "tx-items": def({
    name: "tx-items",
    title: "Master item list",
    source: () => Prisma.sql`(SELECT id::text AS id, itemcode, "itemName", "itemSchedule" FROM "Items") t`,
    columns: [text("itemcode", "Item code", { copy: true }), text("itemName", "Item name", { wrap: true }), text("itemSchedule", "Item schedule"), hiddenId],
    defaultOrder: Prisma.sql`"itemcode" ASC`,
    defaultSort: { key: "itemcode", dir: "asc" },
    tiebreak: Prisma.sql`"id" ASC`,
  }),

  "tx-results": def({
    name: "tx-results",
    title: "Results",
    source: () => Prisma.sql`(
      SELECT id::text AS id, "docketNo", "referenceNo", "tenderBrief", organization, ${ist(`deadline`, "YYYY-MM-DD")} AS deadline,
             "currentStatus", "statusCategory", "quotationNo", "contractNo", competitors, "ourRank", "ourValue",
             "nameOfRank1", "valueOfRank1", "differenceBetweenRank1", "nameOfRank2", "valueOfRank2", "differenceBetweenRank2",
             "tenderUpdateStatus", "nextAction", remarks, cv.cva AS cva,
             CASE WHEN upper(btrim(coalesce("ourRank", ''))) IN ('1', 'L1') THEN
                    CASE WHEN btrim(coalesce("contractNo", '')) <> '' THEN 'L1, contract received' ELSE 'L1, contract pending' END
                  WHEN upper(btrim(coalesce("currentStatus", ''))) NOT IN (${Prisma.join(OPENED)}) THEN 'Bid not opened'
                  WHEN btrim(coalesce("ourRank", '')) = '' THEN 'Result to enter'
                  ELSE 'Not L1' END AS result
      FROM tender_merged m
      -- CVA of the docket's costing items, as Prepare shows it (user, 23-Dec-26): worked out once per docket, not per row.
      LEFT JOIN (SELECT ${Prisma.raw(docketKey("d"))} AS k, string_agg(DISTINCT ${Prisma.raw(CVA)}, ' | ') AS cva
                 FROM "CostingSheetDetails" csd JOIN tender_merged d ON d.id = csd."tenderMergedId"
                 WHERE btrim(coalesce(csd.cva, '')) <> '' AND d."deleteRequestedAt" IS NULL GROUP BY 1) cv ON cv.k = ${Prisma.raw(docketKey("m"))}
      WHERE apm = 'YES' AND participated IS TRUE AND "deleteRequestedAt" IS NULL) t`,
    columns: [
      text("docketNo", "Docket", { copy: true }),
      text("referenceNo", "Reference no", { copy: true, frozen: true }),
      text("result", "Result", { tones: RESULT_TONES }),
      text("tenderBrief", "Brief", { wrap: true }),
      text("organization", "Organisation"),
      text("cva", "CVA", { wrap: true }),
      dayCol("deadline", "Deadline", { frozen: true }),
      text("currentStatus", "Current status", { edit: CURRENT_STATUS_OPTIONS }),
      text("statusCategory", "Status category"),
      text("quotationNo", "Quotation no"),
      text("contractNo", "Contract number", { editText: true }),
      text("competitors", "Competitors", { wrap: true }),
      text("ourRank", "Our rank", { editText: true }),
      text("ourValue", "Our value", { editText: true }),
      text("nameOfRank1", "L1 party name", { editText: true }),
      text("valueOfRank1", "L1 price", { editText: true }),
      text("differenceBetweenRank1", "L1 diff (%)"),
      text("nameOfRank2", "L2 party name", { editText: true }),
      text("valueOfRank2", "L2 price", { editText: true }),
      text("differenceBetweenRank2", "L2 diff (%)"),
      text("tenderUpdateStatus", "Tender update status", { edit: ["OPEN", "CLOSED"] }),
      text("nextAction", "Next action", { edit: NEXT_ACTIONS }),
      text("remarks", "Remarks", { editText: "multiline", wrap: true }),
      hiddenId,
    ],
    stats: [
      { label: "Results to enter", note: "Bid opened, our rank blank", sql: Prisma.sql`count(*) FILTER (WHERE "result" = 'Result to enter')`, filter: { key: "result", values: ["Result to enter"] } },
      { label: "We are L1", sql: Prisma.sql`count(*) FILTER (WHERE "result" LIKE 'L1,%')`, filter: { key: "result", values: ["L1, contract pending", "L1, contract received"] } },
      { label: "L1, contract pending", note: "No contract number yet", sql: Prisma.sql`count(*) FILTER (WHERE "result" = 'L1, contract pending')`, filter: { key: "result", values: ["L1, contract pending"] } },
      { label: "L1, contract received", sql: Prisma.sql`count(*) FILTER (WHERE "result" = 'L1, contract received')`, filter: { key: "result", values: ["L1, contract received"] } },
    ],
    statsBeside: true,
    defaultOrder: Prisma.sql`"deadline" DESC NULLS LAST`,
    defaultSort: { key: "deadline", dir: "desc" },
    tiebreak: Prisma.sql`"id"::int ASC`,
  }),

  // The daily tick is kept per responsibility and IST day. The source stores that day as IST midnight in UTC into a DATE
  // column, which keeps the day before (sop/route.ts parseIstDateToUTC); the same convention here, so its ticks still match.
  "tx-sop": def({
    name: "tx-sop",
    title: "SOP",
    source: (scope) => {
      const day = istDayOf(scope);
      return Prisma.sql`(
        SELECT r.id::text AS id, r."columnName", r.description, r."doneFromWhere", r.source, r."isManual", r."allocatedTo", r.email,
               coalesce(l."isChecked", false) AS "dailyLogCheck", r."dailyLogEnabled", r."dateEnabled",
               CASE WHEN l."isChecked" THEN 'Done by ' || coalesce(l."checkedBy", 'unknown') ELSE 'Not done for ' || ${day}::text END AS info,
               to_char(r.date + 1, 'YYYY-MM-DD') AS date
        FROM sop_responsibilities r
        LEFT JOIN sop_daily_logs l ON l."sopResponsibilityId" = r.id AND l.date = ${day}::date - 1) t`;
    },
    columns: [
      text("columnName", "Column name", { editText: true }),
      text("description", "Description", { editText: "multiline", wrap: true }),
      text("doneFromWhere", "Done from where", { editText: true }),
      text("source", "Source", { edit: SOP_SOURCES, tones: { MANUAL: "accent", AI: "warning" } }),
      yesNo("isManual", "Manual", { edit: YES_NO }),
      text("allocatedTo", "Allocated to", { editText: true }),
      text("email", "Email", { editText: true }),
      yesNo("dailyLogCheck", "Daily log", { edit: YES_NO, words: ["Done", "Not done"], note: "info" }),
      text("info", "Info", { hidden: true }),
      yesNo("dailyLogEnabled", "Daily log on", { edit: YES_NO }),
      yesNo("dateEnabled", "Date on", { edit: YES_NO }),
      dayCol("date", "Date", { editText: true }),
      hiddenId,
    ],
    defaultOrder: Prisma.sql`"columnName" ASC`,
    defaultSort: { key: "columnName", dir: "asc" },
    tiebreak: Prisma.sql`"id"::int ASC`,
    defaultSize: 50,
  }),

  "tx-activity": def({
    name: "tx-activity",
    title: "Activity log",
    source: () => Prisma.sql`(
      SELECT id, "createdAt" AS at, ${ist(`"createdAt"`, "YYYY-MM-DD")} AS day, ${ist(`"createdAt"`, "HH12:MI:SS AM")} AS "time",
             coalesce("userName", 'Unknown') AS "userName", "userEmail", action, "tableName", "recordId", "referenceNo", details
      FROM activity_logs) t`,
    columns: [
      dayCol("day", "Date", { note: "time" }),
      text("time", "Time", { hidden: true }),
      { key: "at", label: "At", kind: "time", hidden: true },
      text("userName", "User", { note: "userEmail" }),
      text("userEmail", "Email", { hidden: true }),
      text("action", "Action", { tones: { CREATE: "accent", UPDATE: "neutral", DELETE: "critical" } }),
      text("tableName", "Table"),
      text("referenceNo", "Reference no"),
      text("recordId", "Record"),
      text("details", "Details", { wrap: true }),
    ],
    defaultOrder: Prisma.sql`"at" DESC`,
    defaultSort: null,
    tiebreak: Prisma.sql`"id" ASC`,
  }),

  // One DB field fed by several sheet headers; its display name is the first one set among them (admin/mappings.tsx).
  "tx-mappings": def({
    name: "tx-mappings",
    title: "Column mappings",
    source: () => Prisma.sql`(
      SELECT id::text AS id, "dbField", "excelHeader", "displayName" AS "ownDisplayName",
             coalesce("displayName", (SELECT g."displayName" FROM column_mappings g WHERE g."dbField" = m."dbField" AND g.status = 'active' AND g."displayName" IS NOT NULL ORDER BY g.id LIMIT 1)) AS "displayName"
      FROM column_mappings m WHERE status = 'active') t`,
    columns: [
      text("dbField", "DB field"),
      text("displayName", "Display name", { editText: true, editKey: "ownDisplayName" }),
      text("ownDisplayName", "Own display name", { hidden: true }),
      text("excelHeader", "Excel header", { editText: true }),
      hiddenId,
    ],
    defaultOrder: Prisma.sql`"dbField" ASC`,
    defaultSort: { key: "dbField", dir: "asc" },
    tiebreak: Prisma.sql`"id"::int ASC`,
    defaultSize: 50,
  }),

  "tx-indices": def({
    name: "tx-indices",
    title: "Column order",
    source: () => Prisma.sql`(
      SELECT id::text AS id, "columnName", "displayName", "displayOrder", visible, CASE status WHEN 'deleted' THEN 'Deleted' ELSE 'Active' END AS status, "createdAt" AS created
      FROM column_indices) t`,
    columns: [
      text("columnName", "Column name"),
      text("displayName", "Display name", { editText: true }),
      { key: "displayOrder", label: "Index", kind: "number", format: "int", editText: true },
      yesNo("visible", "Visible", { edit: YES_NO }),
      text("status", "Status", { tones: { Active: "good", Deleted: "critical" } }),
      { key: "created", label: "Created", kind: "time", hidden: true },
      hiddenId,
    ],
    // Columns with the same index are sorted by creation date (the source's note).
    defaultOrder: Prisma.sql`"displayOrder" ASC, "created" ASC`,
    defaultSort: { key: "displayOrder", dir: "asc" },
    tiebreak: Prisma.sql`"id"::int ASC`,
    defaultSize: 50,
  }),

  "tx-groups": def({
    name: "tx-groups",
    title: "Merged columns",
    source: () => Prisma.sql`(
      SELECT id::text AS id, label, separator, array_to_string(ARRAY(SELECT json_array_elements_text(fields::json)), ', ') AS fields
      FROM column_groups WHERE status = 'active') t`,
    columns: [
      text("label", "Label", { editText: true }),
      text("separator", "Separator", { editText: true }),
      text("fields", "Fields", { editText: true, wrap: true }),
      hiddenId,
    ],
    defaultOrder: Prisma.sql`"label" ASC`,
    defaultSort: { key: "label", dir: "asc" },
    tiebreak: Prisma.sql`"id"::int ASC`,
  }),

  // Developers only, as in the source (actions/tender-delete.ts listDeleteRequests).
  "tx-delete-requests": def({
    name: "tx-delete-requests",
    title: "Delete requests",
    roles: ["developer"],
    source: () => Prisma.sql`(
      SELECT m.id::text AS id, m."referenceNo", m."docketNo", m.organization, m."tenderBrief", coalesce(u.name, u.email) AS "requestedBy",
             m."deleteReason" AS reason, ${ist(`m."deleteRequestedAt"`, "YYYY-MM-DD")} AS "requestedAt", m."deleteRequestedAt" AS at
      FROM tender_merged m LEFT JOIN users u ON u.id = m."deleteRequestedById" WHERE m."deleteRequestedAt" IS NOT NULL) t`,
    columns: [
      text("referenceNo", "Reference no", { copy: true }),
      text("docketNo", "Docket"),
      text("organization", "Organisation"),
      text("tenderBrief", "Brief", { wrap: true }),
      text("requestedBy", "Requested by"),
      text("reason", "Reason", { wrap: true }),
      dayCol("requestedAt", "Requested"),
      { key: "at", label: "At", kind: "time", hidden: true },
      hiddenId,
    ],
    defaultOrder: Prisma.sql`"at" ASC`,
    defaultSort: { key: "requestedAt", dir: "asc" },
    tiebreak: Prisma.sql`"id"::int ASC`,
  }),
} satisfies Record<string, TableDef>;

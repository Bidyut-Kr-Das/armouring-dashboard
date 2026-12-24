import { Prisma } from "../generated/prisma/client.ts";
import type { ColumnDef, SqlTableDef } from "./defs.ts";
import { TENDER_FIELDS } from "../tender-desk/tender-fields.ts";

// Tender desk (lib/tender-desk/pages.ts): see lib/tables/defs-tx.ts. The tender_merged views of the Tender Executive Dashboard
// (user, 18-Dec-26): Find > Tenders (its v3 Find page, components/v3/home), and the four participation pages
// (components/v2/pre-participation, scopes of lib/tenderexec/tender-query.ts scopeSql) as Decide > Waiting / Not participated,
// Prepare > Costing pending, Submitted > Submitted bids. Same columns, labels and order; the source's stacked columns are
// column groups. One row per tender_merged row (the source drew a docket's rows under one docket cell); the Dockets figure
// counts dockets as the source's header did. Edits: app/tender-desk/_tenders/actions.ts (the ported actions).

/** Dates are stored as UTC instants; shown and filtered as the IST day. */
const IST = "interval '330 minutes'";
const day = (c: string) => `to_char(${c} + ${IST}, 'YYYY-MM-DD')`;
const stamp = (c: string) => `to_char(${c} + ${IST}, 'YYYY-MM-DD HH24:MI')`;
/** Today's IST midnight as a stored instant (the source's todayStart). */
const TODAY = `(date_trunc('day', now() AT TIME ZONE 'Asia/Kolkata') - ${IST})`;
export const docketKey = (a: string) => `coalesce(nullif(upper(btrim(${a}."docketNo")), ''), '__row_' || ${a}.id::text)`;

export const DECISIONS = ["YES", "NO", "NOT_DECIDED"] as const;
export const NEXT_ACTIONS = ["UPDATE_FROM_AB_LETTER", "BG_REFUND_LETTER_TO_BE_SENT", "FOLLOW_UP_FOR_FINANCIAL_STATUS", "REVERSE_AUCTION_PENDING", "COUNTER_OFFER_YES", "COUNTER_OFFER_NO", "BID_VALIDITY_NOT_ACCEPTED"] as const;
export const CURRENT_STATUS = ["AWARDED", "FINANCIAL EVALUATION", "TENDER CANCELLED", "TECHNICAL BID OPENED", "NOT EVALUATED", "DISQUALIFIED"] as const;
export const REASON_NOT_APM = ["Not Enlisted", "BIS Issue", "Special Certification Required", "Poor Payment Terms", "Quantity Restrain"] as const;
const YES_NO = ["Yes", "No"] as const;
const BOOL = ["true", "false"] as const;
const DECISION_TONES = { YES: "good", NO: "critical", NOT_DECIDED: "neutral" } as const;

/** One column and the SQL (over the row `r`) that gives it. */
export type Col = ColumnDef & { sql: string };
const col = (key: string, label: string, sql: string, o: Partial<ColumnDef> = {}): Col => ({ key, label, kind: "text", sql, ...o });
const field = (key: string, label: string, o: Partial<ColumnDef> = {}) => col(key, label, `r."${key}"`, o);
const edit = (key: string, label: string, o: Partial<ColumnDef> = {}) => field(key, label, { editText: true, ...o });
const pick = (key: string, label: string, values: readonly string[], o: Partial<ColumnDef> = {}) => field(key, label, { edit: values, ...o });
const dayCol = (key: string, label: string, o: Partial<ColumnDef> = {}) => col(key, label, day(`r."${key}"`), { kind: "day", ...o });
const bool = (key: string, label: string, o: Partial<ColumnDef> = {}) => col(key, label, `r."${key}"`, { kind: "bool", ...o });

// Derived cells, as lib/tenderexec/tender-query.ts DERIVED_VALUE_SQL gives them (docket-wide where the source reads "docketIds").
const ASSIGNED = `(SELECT string_agg(a.name, ', ' ORDER BY ta.id) FROM tender_associations ta JOIN associations a ON a.id = ta."associationId" WHERE ta."tenderMergedId" = r.id)`;
const ASSIGNED_DAY = `(SELECT ${day('min(ta."createdAt")')} FROM tender_associations ta WHERE ta."tenderMergedId" = r.id)`;
const TYPE = `CASE WHEN r."tenderType" = 'GEM' THEN 'Gem' ELSE 'Non-Gem' END`;
/**
 * What the automatic APP made of the tender and why (lib/tender-desk/auto-app.ts): "Yes: …", "No: …" or "Left to a person: …";
 * blank when it has not read the tender. An automatic APP a person changed afterwards says so.
 */
const AUTO_APP = `(SELECT CASE WHEN a.applied AND a.verdict <> r.app THEN a.note || ' (changed by a person since)' ELSE a.note END FROM tender_auto_app a WHERE a.tender_id = r.id)`;
const costing = (expr: string) => `(SELECT string_agg(DISTINCT ${expr}, ' | ') FROM "CostingSheetDetails" csd WHERE csd."tenderMergedId" = ANY(r."docketIds") AND btrim(coalesce(${expr}, '')) <> '')`;
/**
 * CVA of a costing item, as the costing sheet heads it: MFG % @ INTT % @ INSP % (lib/tenderexec/services/smartsheetEnrichmentService.ts).
 * Stored as "9.00@1.00@0.50", shown with its three names. A value that is not exactly three parts is shown as stored:
 * which part is missing or extra is not known.
 */
export const CVA = `regexp_replace(btrim(csd.cva), '^([^@]+)@([^@]+)@([^@]+)$', 'MFG \\1% · INTT \\2% · INSP \\3%')`;
const ERP_ITEMS = costing(`btrim(csd."proposedErpItemName") || coalesce(' (' || nullif(btrim(csd."proposedErpQuantity"), '') || ')', '')`);
const TYPE_TESTS = `(SELECT string_agg(DISTINCT csd."itemCode" || ' - ' || tt."testCertificateNo", ' | ') FROM "CostingSheetDetails" csd JOIN type_tests tt ON upper(btrim(tt."itemCode")) = upper(btrim(csd."itemCode")) WHERE csd."tenderMergedId" = ANY(r."docketIds"))`;
/**
 * A file as a "files" cell reads it (format "files", components/table/server-data-table.tsx): name, view link, download link, tab-separated.
 * Web links open as they are (a Drive file downloads through uc?export=download); office network files (an encrypted path in
 * `source`) go through the ported executive-files routes, which check only the token's shape, as the source's FileRow sent it.
 */
const EXEC = (kind: "view" | "download", token: string) => `'/api/tender-desk/executive-files/${kind}/' || ${token} || '?auth=Bearer%20MOCK_TOKEN_LASERPOWER_SECURE_AUTH_SCOPE'`;
export const fileLine = (name: string, url: string, token: string) => {
  const drive = `coalesce(substring(${url} from '[?&]id=([A-Za-z0-9_-]+)'), substring(${url} from '/file/d/([A-Za-z0-9_-]+)'))`;
  const http = `${url} ~ '^https?://'`;
  const net = `${token} ~ '^[0-9a-f]{32,}$'`;
  const view = `CASE WHEN ${http} THEN ${url} WHEN ${net} THEN ${EXEC("view", token)} END`;
  const down = `CASE WHEN ${http} AND ${drive} IS NOT NULL THEN 'https://drive.google.com/uc?export=download&id=' || ${drive} WHEN ${http} THEN ${url} WHEN ${net} THEN ${EXEC("download", token)} END`;
  return `coalesce(nullif(regexp_replace(btrim(${name}), '[\t\r\n]+', ' ', 'g'), ''), 'File') || E'\t' || coalesce(${view}, '') || E'\t' || coalesce(${down}, '')`;
};
const TF_LINE = fileLine("tf.name", "tf.url", "tf.source");
const tagged = (tag: string, what = "tf.url", ofDocket = false) =>
  `(SELECT ${what} FROM tender_files tf WHERE tf."tenderMergedId" = ${ofDocket ? `ANY(r."docketIds")` : "r.id"} AND '${tag}' = ANY(tf.tags) ORDER BY ${ofDocket ? `(tf."tenderMergedId" = r.id) DESC, ` : ""}tf.id LIMIT 1)`;
const FILES = `(SELECT string_agg(${TF_LINE}, E'\n' ORDER BY tf.id) FROM tender_files tf WHERE tf."tenderMergedId" = r.id)`;
const RAW_MATERIALS = `(SELECT string_agg(kv.key || ': ' || kv.value, ' | ') FROM jsonb_each_text(CASE WHEN pg_input_is_valid(r."rawMaterials", 'jsonb') THEN r."rawMaterials"::jsonb END) kv WHERE btrim(kv.value) <> '')`;
const REPORTINGS = `(SELECT string_agg(rp.officer || coalesce(' (qty ' || nullif(btrim(rp.quantity), '') || ')', ''), ' | ' ORDER BY rp.id) FROM reportings rp WHERE rp."tenderMergedId" = r.id)`;
/** A non-empty RA qualification rule makes it a reverse auction (mapTenderSliceToEpcRecords). */
/** Where the tender stands (user, 19-Dec-26), as the stage pages list it: Decide (APM not given), Prepare, Submitted. */
// shortcut: reads the row's own participated, not the docket roll-up Prepare uses; a docket split across rows may differ.
const STAGE = `CASE WHEN r.apm = 'NOT_DECIDED' THEN 'Decide' WHEN r.apm = 'NO' THEN 'Not approved'
  WHEN r."participated" IS TRUE THEN 'Submitted' WHEN r."participated" IS FALSE OR r.deadline IS NULL OR r.deadline < ${TODAY} THEN 'Not participated' ELSE 'Prepare' END`;
const STAGE_TONES = { Decide: "warning", "Not approved": "critical", Prepare: "accent", "Not participated": "neutral", Submitted: "good" } as const;
const RA = `CASE WHEN btrim(coalesce(r."raQualificationRule", '')) <> '' THEN true ELSE r."reverseAuctionApplicable" END`;

/** The row the table reads: `r`, tender_merged with the derived ids; `id` is the tender_merged id the edits use. */
const select = (cols: Col[]) => cols.map((c) => `${c.sql} AS "${c.key}"`).join(", ");
const ID = col("id", "id", "r.id::text", { hidden: true });

// ── Find > Tenders (components/v3/home/columns.tsx + drawer.tsx) ──
// The eight columns people scan every day, then the drawer's groups as column groups (closed: one column under the group's name).
const daysLeft = `(r.deadline + ${IST})::date - (now() AT TIME ZONE 'Asia/Kolkata')::date`;
const group = (name: string, cols: Col[]) => cols.map((c) => ({ ...c, group: name }));
const FIND_COLS: Col[] = [
  ID,
  // Tender no, type and deadline stay pinned on every tender desk table (user, 23-Dec-26).
  col("referenceNo", "Reference", `r."referenceNo"`, { copy: true, frozen: true }),
  field("organization", "Organisation", { note: "departmentName" }),
  field("tenderBrief", "Item", { wrap: true }),
  col("totalQuantity", "Qty", `coalesce(nullif(r."totalQuantity", ''), r.quantity)`),
  field("value", "Value"),
  dayCol("deadline", "Deadline", { note: "dueIn", frozen: true }),
  col("dueIn", "Due", `CASE WHEN r.deadline IS NULL THEN NULL WHEN ${daysLeft} < 0 THEN 'Passed' WHEN ${daysLeft} = 0 THEN 'Today' WHEN ${daysLeft} = 1 THEN 'In 1 day' ELSE 'In ' || ${daysLeft} || ' days' END`, { hidden: true }),
  field("aiRelevanceReason", "AI relevance", { wrap: true }),
  col("assignedTo", "Assigned to", ASSIGNED), // edited through the page's EditSpec options (the people)
  col("aiRelevant", "AI relevant", `r."aiRelevanceValid"`, { kind: "bool", hidden: true }),
  ...group("Bid calendar", [
    dayCol("previousDeadline", "Previous deadline"),
    edit("technicalClarificationTimeAllowed", "Technical clarification time"),
    dayCol("tenderOpeningDate", "Bid opening"),
    col("reverseAuctionApplicable", "Reverse auction applicable", RA, { kind: "bool", edit: BOOL }),
    col("reverseAuctionStartDate", "Reverse auction start", stamp(`r."reverseAuctionStartDate"`), { editText: true }),
    col("reverseAuctionEndDate", "Reverse auction end", stamp(`r."reverseAuctionEndDate"`), { editText: true }),
    edit("raQualificationRule", "RA qualification rule"),
    edit("bidOfferValidity", "Bid offer validity"),
    bool("bidValidityExpired", "Bid validity expired", { edit: BOOL }),
  ]),
  ...group("Items", [
    field("itemCategory", "Item category"),
    pick("category", "Category", ["Manufacturing", "EPC"]),
    pick("subCategory", "Sub category", ["Cables & Conductors", "Water Distribution", "Power Distribution", "Power Transmission", "Railways", "Solar"]),
    field("size", "Size"),
    col("proposedErpItemName", "Proposed ERP item name", ERP_ITEMS, { wrap: true }),
  ]),
  ...group("Buyer", [
    field("ministryStateName", "Ministry / state"),
    field("departmentName", "Department"),
    field("officeName", "Office"),
    field("consigneesReportingOfficer", "Consignees / reporting officer"),
    edit("location", "Location"),
    col("locationCount", "Location count", `r."locationCount"`, { kind: "number", format: "int" }),
    field("state", "State"),
    field("tenderFor", "Tender for"),
  ]),
  ...group("EMD", [
    edit("emd", "EMD"),
    edit("documentFees", "Document fees"),
    pick("emdPaymentMode", "Payment mode", ["Draft", "Bank Guarantee", "Online", "NO"]),
    edit("bgNoUtrNo", "BG no / UTR no"),
    dayCol("emdValidity", "EMD validity"),
    field("advisoryBank", "Advisory bank"),
    edit("beneficiaryBankDetails", "Beneficiary bank details"),
  ]),
  ...group("Result", [
    pick("currentStatus", "Current status", CURRENT_STATUS),
    field("bidStatus", "Bid status"),
    edit("ourRank", "Our rank"),
    edit("ourValue", "Our value"),
    edit("loiPoNoAndDate", "LOI / PO no and date"),
  ]),
  ...group("Decision", [
    pick("app", "APP", DECISIONS, { tones: DECISION_TONES, width: 100 }),
    col("autoApp", "Auto APP", AUTO_APP, { wrap: true, width: 300 }),
    pick("aps", "APS", DECISIONS, { tones: DECISION_TONES, width: 100 }),
    pick("apm", "APM", DECISIONS, { tones: DECISION_TONES, width: 100 }),
    bool("participated", "Participated", { edit: BOOL }),
    edit("reason", "Reason for not participation", { editText: "multiline" }),
    pick("reasonForNotAPM", "Reason for not approval", REASON_NOT_APM),
    edit("remarks", "Remarks", { editText: "multiline" }),
    edit("finalRemarks", "Final remarks", { editText: "multiline" }),
  ]),
  ...group("Links", [edit("docketNo", "Docket no", { copy: true }), edit("contractNo", "Contract no")]),
  ...group("Source", [
    field("scrapedDate", "Scraped date"),
    field("source", "Portal"),
    edit("website", "Website"),
    field("currency", "Currency"),
    field("parseStatus", "Parse status"),
    field("sheetStatus", "Sheet status"),
    field("markedStatus", "Marked status"),
    col("slNo", "Sl no", `r."slNo"`, { kind: "number", format: "int" }),
  ]),
];

const strip = (cols: Col[]): ColumnDef[] => cols.map(({ sql: _sql, ...c }) => c);
const base = { roles: [], defaultSize: 50 } as const;

// ── Find > Tenders = the source's main tenders table (components/v2/tenders/columns.tsx buildTenderColumns, user 18-Dec-26) ──
// Every tender_merged column, in the order, under the names and merged as the admin set them on Settings (column_indices:
// order, visible, display name; column_mappings: display name; column_groups: merged columns, here a column group). A Find
// column above gives a field its edit, tones and derived value (Assigned to, AI relevance...); the rest is the stored value.
const humanize = (k: string) => k.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/^./, (c) => c.toUpperCase());
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const FIND_KEYS = new Set(FIND_COLS.map((c) => c.key));
const ALL_COLS: Col[] = [
  ...FIND_COLS.map(({ group: _group, ...c }) => c),
  col("stage", "Stage", STAGE, { tones: STAGE_TONES }),
  col("type", "Type", TYPE, { tones: { Gem: "accent", "Non-Gem": "neutral" }, width: 110, frozen: true }),
  col("reportings", "Reporting Officers", REPORTINGS, { wrap: true }),
  col("tenderFiles", "Files", FILES, { format: "files" }),
  ...TENDER_FIELDS.filter(([n]) => !FIND_KEYS.has(n) && n !== "id").map(([n, k]) =>
    k === "day" ? dayCol(n, humanize(n)) : col(n, humanize(n), `r."${n}"`, { kind: k, ...(k === "number" && { format: "plain" as const }) }),
  ),
];

export type ColumnIndexRow = { columnName: string; displayName: string | null; visible: boolean };
export type ColumnGroupRow = { label: string; fields: string };
export type ColumnMappingRow = { dbField: string; displayName: string | null };

/** The columns as the admin set them (pure; tests/tenderexec/tender-columns.test.ts). Unlisted columns follow, as in the source. */
export function adminColumns(cols: readonly Col[], idx: ColumnIndexRow[], groups: ColumnGroupRow[], maps: ColumnMappingRow[], pinned: readonly string[] = [], off: readonly string[] = []): ColumnDef[] {
  const byKey = new Map(cols.map((c) => [norm(c.key), c]));
  const named = new Map(maps.filter((m) => m.displayName?.trim()).map((m) => [norm(m.dbField), m.displayName!.trim()]));
  const merged = new Map<string, { label: string; fields: string[] }>();
  for (const g of groups) {
    let fields: unknown;
    try {
      fields = JSON.parse(g.fields);
    } catch {
      fields = g.fields.split(",");
    }
    if (Array.isArray(fields)) merged.set(norm(g.label), { label: g.label, fields: fields.map(String) });
  }
  // The admin's own name wins; one that only repeats the field name ("app") falls back to the mapping, then to ours.
  const label = (c: Col, own?: string | null) => (own?.trim() && own.trim() !== c.key ? own.trim() : named.get(norm(c.key)) ?? c.label);
  const out: ColumnDef[] = [];
  const used = new Set<string>();
  const put = (c: Col, o: Partial<ColumnDef>) => {
    if (used.has(c.key)) return;
    used.add(c.key);
    const { sql: _sql, ...def } = c;
    out.push({ ...def, ...o });
  };
  put(ID, {});
  // A merged column decides for its fields: the field's own entry (often hidden, as it shows merged) is not used.
  const inGroup = new Set([...merged.values()].flatMap((g) => g.fields.map(norm)));
  for (const i of idx) {
    const g = merged.get(norm(i.columnName));
    if (g) {
      for (const f of g.fields) {
        const c = byKey.get(norm(f));
        if (c) put(c, i.visible ? { label: label(c), group: g.label } : { hidden: true });
      }
      continue;
    }
    if (inGroup.has(norm(i.columnName))) continue;
    const c = byKey.get(norm(i.columnName));
    if (c) put(c, i.visible ? { label: label(c, i.displayName) } : { hidden: true });
  }
  for (const c of cols) put(c, c.hidden ? {} : { label: label(c) });
  // What the page is for comes right after Reference, not 15 columns off screen; what another page decides is not shown (user, 19-Dec-26).
  for (const c of out) if (off.includes(c.key)) c.hidden = true;
  const front = pinned.flatMap((k) => out.filter((c) => c.key === k && !c.hidden)).map((c) => ({ ...c, group: undefined }));
  const rest = out.filter((c) => !front.some((x) => x.key === c.key));
  const at = rest.findIndex((c) => c.key === "referenceNo") + 1;
  return at > 0 ? [...rest.slice(0, at), ...front, ...rest.slice(at)] : [...front, ...rest];
}
const DECISION_KEYS = ["app", "aps", "apm"];

/**
 * The full tender table over tender_merged rows matching `where` (user, 19-Dec-26: the stages): Find lists and allocates,
 * Decide sets APP / APS / APM, Prepare answers Participated, Submitted follows the bid. `pinned` follow Reference; `off` are hidden.
 */
const fullTable = (name: string, title: string, where: string, pinned: readonly string[], off: readonly string[], stats: SqlTableDef["stats"]): SqlTableDef => ({
  ...base,
  name,
  title,
  source: () => Prisma.sql`(SELECT ${Prisma.raw(select(ALL_COLS))} FROM (SELECT m.*, ARRAY[m.id] AS "docketIds" FROM tender_merged m WHERE m."deleteRequestedAt" IS NULL AND ${Prisma.raw(where)}) r) t`,
  columns: strip(ALL_COLS),
  // Read on every request (and the cached first page): an admin's change on Settings shows at once.
  columnsFor: async () => {
    const { db } = await import("../db.ts");
    const [idx, groups, maps] = await Promise.all([
      db.columnIndex.findMany({ where: { status: "active" }, orderBy: [{ displayOrder: "asc" }, { createdAt: "asc" }], select: { columnName: true, displayName: true, visible: true } }),
      db.columnGroup.findMany({ where: { status: "active" }, select: { label: true, fields: true } }),
      db.columnMapping.findMany({ where: { status: "active" }, select: { dbField: true, displayName: true } }),
    ]);
    return adminColumns(ALL_COLS, idx, groups, maps, pinned, off);
  },
  stats,
  defaultOrder: Prisma.sql`"id"::int DESC`,
  defaultSort: null,
  tiebreak: Prisma.sql`"id" ASC`,
});

// Find: every tender, with its stage and who it is allocated to; the APM decision is Decide's, participation Prepare's.
const tenders = fullTable("tx-tenders", "Tenders", "true", ["stage", "assignedTo"], [...DECISION_KEYS, "autoApp", "participated"], [
    { label: "Tenders", sql: Prisma.sql`count(*)` },
    { label: "Relevant, not assigned", sql: Prisma.sql`count(*) FILTER (WHERE "aiRelevant" AND "assignedTo" IS NULL)`, note: "AI says relevant, nobody assigned" },
    { label: "Relevant, assigned", sql: Prisma.sql`count(*) FILTER (WHERE "aiRelevant" AND "assignedTo" IS NOT NULL)` },
    { label: "Deadlines in 7 days", sql: Prisma.sql`count(*) FILTER (WHERE "dueIn" IN ('Today', 'In 1 day', 'In 2 days', 'In 3 days', 'In 4 days', 'In 5 days', 'In 6 days', 'In 7 days'))` },
]);

// Decide: tenders whose APM is not given yet. APM YES moves a tender to Prepare (participation); APM NO leaves it here no more.
const approval = fullTable("tx-approval", "Waiting for APP / APS / APM", `m.apm = 'NOT_DECIDED'`, ["app", "autoApp", "aps", "apm", "assignedTo"], ["participated", "stage"], [
  { label: "Waiting", sql: Prisma.sql`count(*)` },
  { label: "APP given", sql: Prisma.sql`count(*) FILTER (WHERE app <> 'NOT_DECIDED')` },
  { label: "APP by the rule", sql: Prisma.sql`count(*) FILTER (WHERE "autoApp" LIKE 'Yes:%' OR "autoApp" LIKE 'No:%')` }, // the automatic APP (lib/tender-desk/auto-app.ts)
  { label: "APS given", sql: Prisma.sql`count(*) FILTER (WHERE aps <> 'NOT_DECIDED')` },
  { label: "AI relevant", sql: Prisma.sql`count(*) FILTER (WHERE "aiRelevant")` },
]);

// ── The participation pages (components/v2/pre-participation/columns.tsx) ──
export type TxScope = "home" | "postParticipation" | "notParticipated" | "quotationPending";

/** Docket fields a blank row takes from a sibling (tender-query.ts DOCKET_FILL, docketRollup). */
const FILL: Record<string, "bool" | "date" | "text" | "status"> = {
  participated: "bool", reverseAuctionApplicable: "bool", reverseAuctionStartDate: "date", reverseAuctionEndDate: "date", expectedRaDate: "text",
  raQualificationRule: "text", currentStatus: "status", ourRank: "text", contractNo: "text", loiPoNoAndDate: "text",
};
const fill = (name: string, kind: (typeof FILL)[string]) => {
  const c = `m."${name}"`;
  if (kind === "bool") return `coalesce(${c}, bool_or(${c}) OVER w)`;
  if (kind === "date") return `coalesce(${c}, max(${c}) OVER w)`;
  const real = `CASE WHEN upper(btrim(coalesce(${c}, ''))) IN (${kind === "status" ? "'', 'NOT EVALUATED'" : "''"}) THEN NULL ELSE ${c} END`;
  return `coalesce(${real}, max(${real}) OVER w, ${c})`;
};
const ROLLED = Object.entries(FILL).map(([n, k]) => `${fill(n, k)} AS "rolled_${n}"`).join(", ");
/** The SQL reading the docket's value of a FILL field. */
const rolled = (sql: string) => sql.replace(/r\."(\w+)"/g, (m, n: string) => (n in FILL ? `r."rolled_${n}"` : m));

/** The scope's own rows (scopeSql): APM yes, and what the docket's participation answer says. */
const SCOPE: Record<TxScope, string> = {
  home: `r."participated" IS NULL AND r.deadline IS NOT NULL AND r.deadline >= ${TODAY}`,
  postParticipation: `r."participated" IS TRUE`,
  notParticipated: `(r."participated" IS FALSE OR (r."participated" IS NULL AND r.deadline IS NOT NULL AND r.deadline < ${TODAY}))`,
  quotationPending: `(r."participated" IS TRUE OR (r."participated" IS NULL AND r.deadline IS NOT NULL AND r.deadline >= ${TODAY}))
    AND NOT EXISTS (SELECT 1 FROM tender_merged qn WHERE qn.id = ANY(r."docketIds") AND btrim(coalesce(qn."quotationNo", '')) NOT IN ('', '-'))`,
};

/** Columns only "Not participated" and the later pages show, and those they drop (NOT_PARTICIPATED_ONLY / _DROPPED, POST_DROPPED). */
const NOT_PARTICIPATED_ONLY = new Set(["bgNoUtrNo", "issuingBank", "currentStatus", "expectedRaDate", "quotationNo", "competitors", "itemWiseRankEnabled", "ourRank", "ourValue", "nameOfRank1", "valueOfRank1", "differenceBetweenRank1", "nameOfRank2", "valueOfRank2", "differenceBetweenRank2", "nextAction", "remarks"]);
const NOT_PARTICIPATED_DROPPED = new Set(["publishedDate", "assignedDate", "typetest", "claimDate", "beneficiaryBankDetails", "statusCategory", "catalogueDone", "officeName", "miiPurchasePreference", "reportings", "website", "raQualificationRule", "startupExemption", "minimumAverageAnnualTurnover", "yearsOfPastExperience", "ePbgDurationMonths"]);
const POST_DROPPED = new Set([...NOT_PARTICIPATED_DROPPED, "reason"]);

/** Related fields shown as one column (the source's STACKS). */
const STACKS: { header: string; members: string[] }[] = [
  { header: "Tender References", members: ["referenceNo", "quotationNo", "contractNo"] },
  { header: "Tender Dates", members: ["deadline", "publishedDate", "assignedDate"] },
  { header: "Price Basis", members: ["price", "applicableIndex", "rawMaterials"] },
  { header: "EMD Details", members: ["emd", "emdPaymentMode", "bgNoUtrNo", "documentFees"] },
  { header: "BG Details", members: ["bgStatus", "bgDate", "bgExpiryDate", "claimDate"] },
  { header: "Reverse Auction", members: ["reverseAuctionApplicable", "reverseAuctionStartDate", "reverseAuctionEndDate", "expectedRaDate", "raQualificationRule"] },
  { header: "Status", members: ["currentStatus", "statusCategory", "tenderUpdateStatus", "nextAction"] },
  { header: "Eligibility", members: ["minimumAverageAnnualTurnover", "oemAverageTurnover", "yearsOfPastExperience", "pastPerformance"] },
  { header: "Exemptions & Preference", members: ["msmeExemption", "startupExemption", "msePurchasePreference", "miiPurchasePreference"] },
  { header: "e-PBG", members: ["ePbgPercentage", "ePbgDurationMonths"] },
  { header: "Bid Terms", members: ["bidOfferValidity", "bidValidityExpired", "contractPeriod", "typeOfBid"] },
  { header: "Clauses", members: ["mediationClause", "arbitrationClause", "technicalClarificationTimeAllowed"] },
  { header: "Office & Contact", members: ["officeName", "website", "location"] },
  { header: "Internal", members: ["assignedTo", "catalogueDone"] },
  { header: "Our Bid", members: ["itemWiseRankEnabled", "ourRank", "ourValue"] },
  { header: "L1 Details", members: ["nameOfRank1", "valueOfRank1", "differenceBetweenRank1"] },
  { header: "L2 Details", members: ["nameOfRank2", "valueOfRank2", "differenceBetweenRank2"] },
];

/** stackColumns: a stack stands where its first kept member stood, its members in the stack's order. */
function stack(cols: Col[]): Col[] {
  const out: Col[] = [];
  const done = new Set<string>();
  for (const c of cols) {
    const s = STACKS.find((x) => x.members.includes(c.key));
    // A pinned column (tender no, deadline) stands alone; the stack is what is left of it.
    const members = s ? s.members.flatMap((k) => cols.filter((m) => m.key === k && !m.frozen)) : [];
    if (!s || c.frozen || members.length < 2) out.push(c);
    else if (!done.has(s.header)) {
      done.add(s.header);
      out.push(...members.map((m) => ({ ...m, group: s.header })));
    }
  }
  return out;
}

function participationCols(scope: TxScope): Col[] {
  const notParticipated = scope === "notParticipated";
  const deadlineNote = `concat_ws(' ', CASE WHEN r."previousDeadline" IS NOT NULL THEN 'Extended from ' || ${day(`r."previousDeadline"`)} END,
    ${notParticipated ? `CASE WHEN r.deadline < ${TODAY} THEN 'Deadline over' END` : "NULL"})`;
  const cols: Col[] = [
    edit("docketNo", "Docket No", { copy: true }),
    col("type", "Tender Type", TYPE, { tones: { Gem: "accent", "Non-Gem": "neutral" }, width: 130, frozen: true }),
    col("referenceNo", "Tender / NIT No", `r."referenceNo"`, { copy: true, frozen: true }),
    // Extended only on post participation (DEADLINE_FIELD).
    dayCol("deadline", "Last Date of Submission", { note: "deadlineNote", frozen: true, ...(scope === "postParticipation" && { editText: true }) }),
    dayCol("publishedDate", "Published Date"),
    col("assignedDate", "Assigned Date", ASSIGNED_DAY, { kind: "day" }),
    field("organization", "Client Name"),
    field("tenderBrief", "Tender Brief", { wrap: true }),
    // As in the source, only pre participation shows the answer; up front, before the items (user, 23-Dec-26).
    ...(scope === "home" ? [bool("participated", "Participated?", { edit: BOOL })] : []),
    col("itemSchedules", "Item Schedule", costing(`btrim(csd."itemSchedule")`), { wrap: true }),
    col("proposedErpItemName", "Proposed ERP Items", ERP_ITEMS, { wrap: true }),
    col("typetest", "Type Test", TYPE_TESTS, { wrap: true }),
    col("costingFileUrl", "Costing File", tagged("costingAttachment", TF_LINE, true), { format: "files" }),
    // Next to the costing file it is read from, not past Remarks as in the source (user, 23-Dec-26).
    col("cva", "CVA", costing(CVA), { wrap: true }),
    col("tenderFiles", "Files", FILES, { format: "files" }),
    col("boqChart", "Comparative Chart", tagged("boqComparativeChart", TF_LINE), { format: "files" }),
    pick("price", "Price", ["FIRM", "VARIABLE"], { tones: { FIRM: "accent", VARIABLE: "warning" } }),
    pick("applicableIndex", "Applicable Index", ["IEEMA", "CACMAI"]),
    col("rawMaterials", "Raw Materials", RAW_MATERIALS, { wrap: true }),
    pick("emdPaymentMode", "EMD Payment Mode", ["Draft", "Bank Guarantee", "Online", "NO"]),
    edit("emd", "EMD"),
    edit("bgDate", "BG Date"),
    edit("bgExpiryDate", "BG Expiry Date"),
    edit("claimDate", "Claim Date"),
    edit("bgNoUtrNo", "BG / UTR No"),
    pick("bgStatus", "BG Status", ["PENDING", "TO BE FOLLOWED UP", "RETURNED"]),
    edit("beneficiaryBankDetails", "Beneficiary Bank Details"),
    edit("issuingBank", "Issuing Bank"),
    pick("currentStatus", "Current Status", CURRENT_STATUS),
    field("statusCategory", "Status Category"),
    edit("reason", "Reason for not Participated", { editText: "multiline", wrap: true }),
    col("reverseAuctionApplicable", "RA", RA, { kind: "bool", edit: BOOL }),
    col("reverseAuctionStartDate", "RA Start", stamp(`r."reverseAuctionStartDate"`), { editText: true }),
    col("reverseAuctionEndDate", "RA End", stamp(`r."reverseAuctionEndDate"`), { editText: true }),
    edit("expectedRaDate", "Expected RA Date"),
    edit("quotationNo", "Quotation No", { copy: true }),
    edit("contractNo", "Contract Number"),
    field("competitors", "Competitors", { wrap: true }),
    bool("itemWiseRankEnabled", "Item-wise Rank", { edit: BOOL }),
    edit("ourRank", "Our Rank"),
    edit("ourValue", "Our Value"),
    edit("nameOfRank1", "L1 Party Name"),
    edit("valueOfRank1", "L1 Price"),
    field("differenceBetweenRank1", "L1 Diff (%)"),
    edit("nameOfRank2", "L2 Party Name"),
    edit("valueOfRank2", "L2 Price"),
    field("differenceBetweenRank2", "L2 Diff (%)"),
    col("tenderUpdateStatus", "Tender Update Status", `coalesce(nullif(btrim(r."tenderUpdateStatus"), ''), 'OPEN')`, { edit: ["OPEN", "CLOSED"] }),
    pick("nextAction", "Next Action", NEXT_ACTIONS),
    edit("remarks", "Remarks", { editText: "multiline", wrap: true }),
    pick("catalogueDone", "Catalogue Done", DECISIONS, { tones: DECISION_TONES }),
    col("assignedTo", "Prep By", ASSIGNED),
    col("officeName", "Office Name @ Consignees Reporting Officer", `concat_ws(' @ ', nullif(r."officeName", ''), nullif(r."consigneesReportingOfficer", ''))`),
    pick("miiPurchasePreference", "MII Purchase Preference", YES_NO),
    col("reportings", "Reporting Officers", REPORTINGS, { wrap: true }),
    edit("website", "Website"),
    edit("raQualificationRule", "RA Qualification Rule"),
    pick("startupExemption", "Startup Exemption", YES_NO),
    edit("minimumAverageAnnualTurnover", "Minimum Avg Annual Turnover"),
    edit("yearsOfPastExperience", "Years of Past Experience"),
    edit("ePbgDurationMonths", "e-PBG Duration (Months)"),
    edit("documentFees", "Document Fees"),
    edit("contractPeriod", "Contract Period"),
    edit("bidOfferValidity", "Bid Offer Validity"),
    bool("bidValidityExpired", "Bid Validity Expired"),
    edit("location", "Location"),
    edit("documentRequiredFromSeller", "Document Required From Seller", { wrap: true }),
    edit("pastPerformance", "Past Performance", { wrap: true }),
    edit("typeOfBid", "Type of Bid"),
    edit("technicalClarificationTimeAllowed", "Technical Clarification Time Allowed"),
    edit("mediationClause", "Mediation Clause"),
    edit("arbitrationClause", "Arbitration Clause"),
    edit("oemAverageTurnover", "OEM Average Turnover"),
    edit("ePbgPercentage", "e-PBG Percentage"),
    pick("msmeExemption", "MSME Exemption", YES_NO),
    pick("msePurchasePreference", "MSE Purchase Preference", YES_NO),
  ];
  const left = scope === "home" ? NOT_PARTICIPATED_ONLY : notParticipated ? NOT_PARTICIPATED_DROPPED : POST_DROPPED;
  return [
    ID,
    col("docketKey", "docketKey", docketKey("r"), { hidden: true }),
    col("deadlineNote", "deadlineNote", `nullif(${deadlineNote}, '')`, { hidden: true }),
    ...stack(cols.filter((c) => !left.has(c.key))),
  ];
}

const participation = (name: string, title: string, scope: TxScope): SqlTableDef => {
  const cols = participationCols(scope);
  return {
    ...base,
    name,
    title,
    // tenderSourceSql with docketRollup, over the dockets that have an APM-yes row (the scope needs APM yes on the row itself).
    source: () => Prisma.sql`(SELECT ${Prisma.raw(rolled(select(cols)))} FROM (
      SELECT m.*, ${Prisma.raw(ROLLED)}, array_agg(m.id) OVER w AS "docketIds"
      FROM tender_merged m
      WHERE m."deleteRequestedAt" IS NULL
        AND ${Prisma.raw(docketKey("m"))} IN (SELECT ${Prisma.raw(docketKey("a"))} FROM tender_merged a WHERE a.apm = 'YES' AND a."deleteRequestedAt" IS NULL)
      WINDOW w AS (PARTITION BY ${Prisma.raw(docketKey("m"))})) r
      WHERE r.apm = 'YES' AND ${Prisma.raw(rolled(SCOPE[scope]))}) t`,
    columns: strip(cols),
    stats: [
      { label: "Dockets", sql: Prisma.sql`count(DISTINCT "docketKey")` },
      { label: "Tenders", sql: Prisma.sql`count(*)` },
    ],
    defaultOrder: Prisma.sql`"deadline" DESC NULLS LAST`,
    defaultSort: { key: "deadline", dir: "desc" },
    tiebreak: Prisma.sql`"id" ASC`,
  };
};

export const TX_TENDERS_TABLES = {
  "tx-tenders": tenders,
  "tx-approval": approval,
  "tx-waiting": participation("tx-waiting", "Waiting for participation", "home"),
  "tx-declined": participation("tx-declined", "Not participated", "notParticipated"),
  "tx-costing": participation("tx-costing", "Costing pending", "quotationPending"),
  "tx-bids": participation("tx-bids", "Submitted bids", "postParticipation"),
} satisfies Record<string, SqlTableDef>;

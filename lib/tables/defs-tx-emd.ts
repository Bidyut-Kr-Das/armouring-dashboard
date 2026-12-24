import { Prisma } from "../generated/prisma/client.ts";
import { EMD_STATUS_OPTIONS } from "../tenderexec/emdStatusOptions.ts";
import { TENDER_REASON_OPTIONS } from "../tenderexec/emdReasonOptions.ts";
import type { ColumnDef, SqlTableDef } from "./defs.ts";
import { fileLine } from "./defs-tx-tenders.ts";

// Tender desk (lib/tender-desk/pages.ts): see lib/tables/defs-tx.ts. Submitted > EMD tracker (emd_merged, the source's
// components/v2/emd), Master data > BOM ("Bom") and Type tests (type_tests). Signed-in readers only (roles: []).

/** The choice that empties a dropdown cell (app/tender-desk/_emd/actions.ts). */
export const EMD_CLEAR = "Clear";

const text = (key: string, label: string, o: Partial<ColumnDef> = {}): ColumnDef => ({ key, label, kind: "text", ...o });
const day = (key: string, label: string): ColumnDef => ({ key, label, kind: "day" });
const money = (key: string, label: string): ColumnDef => ({ key, label, kind: "number", format: "plain" });
const col = (name: string) => Prisma.raw(`"${name}"`);

/**
 * A sheet date as YYYY-MM-DD: "16-Aug-26", "31-12-2025" / "31/12/2025" or ISO. Other text has no date.
 * shortcut: to_date fails the whole query on an impossible day ("31-Feb-26"); none in the data (checked 18-Dec-26), add a guard if one arrives.
 */
const sheetDay = (name: string) => Prisma.sql`CASE
  WHEN ${col(name)} ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}' THEN left(${col(name)}, 10)
  WHEN ${col(name)} ~ '^[0-9]{1,2}-[A-Za-z]{3}-[0-9]{2}$' THEN to_char(to_date(${col(name)}, 'DD-Mon-YY'), 'YYYY-MM-DD')
  WHEN ${col(name)} ~ '^[0-9]{1,2}[-/][0-9]{1,2}[-/][0-9]{4}$' THEN to_char(to_date(replace(${col(name)}, '/', '-'), 'DD-MM-YYYY'), 'YYYY-MM-DD') END`;
/** "30,00,000.00" as a number; other text has none. */
const amount = (name: string) => Prisma.sql`CASE WHEN ${col(name)} ~ '^[0-9,]+(\\.[0-9]+)?$' THEN replace(${col(name)}, ',', '')::float8 END`;
const istDay = (name: string) => Prisma.sql`to_char(${col(name)} AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD')`;

const REFUNDED = Prisma.sql`"statusRefundedPending" = 'REFUNDED'`;
const PENDING = Prisma.sql`"statusRefundedPending" = 'PENDING'`;
const WRITTEN_OFF = Prisma.sql`"statusRefundedPending" = 'WRITTEN OFF'`;

const emd: SqlTableDef = {
  name: "tx-emd",
  title: "EMD tracker",
  roles: [],
  source: () => Prisma.sql`(
    SELECT id, "emdType", "bgNo", "tenderNo", "customerName", "docketNo", "tmNo",
           ${amount("emdAmt")} AS "emdAmt", ${amount("bgAmtLocal")} AS "bgAmtLocal", ${amount("bgAmtFc")} AS "bgAmtFc",
           ${istDay("issueDt")} AS "issueDt", ${sheetDay("bgDate")} AS "bgDate", ${sheetDay("expiryDate")} AS "expiryDate",
           ${sheetDay("claimDate")} AS "claimDate", ${istDay("expectedRefundDateOrRefundedDate")} AS "expectedRefund",
           trantype, "bankName", "partyCode", "staffName", status, match, "bgMatch", "statusPriceAssDone", permanent, "chDdNo",
           "acHolder", "statusAsPerSujibDaAndOther", "canBeRefunded", rank, "poIssueStatus", "aocAwardOfContractStatus",
           "refundableOrNot",
           CASE WHEN upper(btrim("statusRefundedPending")) IN ('WRITTENOFF', 'WRITTEN-OFF') THEN 'WRITTEN OFF'
                ELSE nullif(upper(btrim("statusRefundedPending")), '') END AS "statusRefundedPending",
           "statusOfTender", "conditionsForRefund", "certificateByParty", "certificateByUtility", remarks, "contactNo",
           "contactEmailId", address, "lastEmailSent", ${istDay("lastEmailSentAt")} AS "lastEmailSentAt",
           (nullif(btrim("emailDraft"), '') IS NOT NULL) AS "hasDraft", reason, "createdAt"
    FROM emd_merged) t`,
  columns: [
    text("id", "id", { hidden: true }),
    text("emdType", "EMD type"),
    text("bgNo", "BG no", { editText: true, copy: true }),
    text("tenderNo", "Tender no", { copy: true, frozen: true }),
    text("customerName", "Customer name", { wrap: true }),
    text("docketNo", "Docket no", { editText: true, copy: true }),
    text("tmNo", "TM no", { editText: true }),
    money("emdAmt", "EMD amt"),
    money("bgAmtLocal", "BG amt local"),
    money("bgAmtFc", "BG amt FC"),
    day("issueDt", "Issue date"),
    day("bgDate", "BG date"),
    day("expiryDate", "Expiry date"),
    day("claimDate", "Claim date"),
    day("expectedRefund", "Expected refund date"),
    text("trantype", "Tran type"),
    text("bankName", "Bank name"),
    text("partyCode", "Party code"),
    text("staffName", "Staff name"),
    text("status", "Status", { edit: [...EMD_STATUS_OPTIONS, EMD_CLEAR], tones: { RUNNING: "accent", EXPIRED: "warning", CLOSED: "neutral", OTHER: "neutral" } }),
    text("match", "Match"),
    text("bgMatch", "BG match"),
    text("statusPriceAssDone", "Status price done"),
    text("permanent", "Permanent"),
    text("chDdNo", "CH / DD no"),
    text("acHolder", "A/c holder"),
    text("statusAsPerSujibDaAndOther", "Status as per Sujib"),
    text("canBeRefunded", "Can be refunded"),
    text("rank", "Rank"),
    text("poIssueStatus", "PO issue status"),
    text("aocAwardOfContractStatus", "AOC status"),
    text("refundableOrNot", "Refundable / not"),
    text("statusRefundedPending", "Refunded / pending", { tones: { REFUNDED: "good", PENDING: "warning", "WRITTEN OFF": "critical" } }),
    text("statusOfTender", "Status of tender"),
    text("conditionsForRefund", "Conditions for refund", { wrap: true }),
    text("certificateByParty", "Certificate by party"),
    text("certificateByUtility", "Certificate by utility"),
    text("remarks", "Remarks", { editText: "multiline", wrap: true }),
    text("contactNo", "Contact no", { editText: true, format: "phone" }),
    text("contactEmailId", "Contact email", { editText: "multiline", wrap: true }),
    text("address", "Address", { wrap: true }),
    text("lastEmailSent", "Last email sent", { wrap: true }),
    day("lastEmailSentAt", "Last email sent on"),
    { key: "hasDraft", label: "Email draft", kind: "bool", words: ["Draft kept", "No draft"] },
    text("reason", "Tender conclusion reason", { edit: [...TENDER_REASON_OPTIONS, EMD_CLEAR], wrap: true }),
  ],
  stats: [
    { label: "Refunded", sql: Prisma.sql`count(*) FILTER (WHERE ${REFUNDED})::int`, filter: { key: "statusRefundedPending", values: ["REFUNDED"] } },
    { label: "Pending", sql: Prisma.sql`count(*) FILTER (WHERE ${PENDING})::int`, filter: { key: "statusRefundedPending", values: ["PENDING"] } },
    { label: "Written off", sql: Prisma.sql`count(*) FILTER (WHERE ${WRITTEN_OFF})::int`, filter: { key: "statusRefundedPending", values: ["WRITTEN OFF"] } },
    { label: "Refunded, EMD amt", sql: Prisma.sql`coalesce(round(sum("emdAmt") FILTER (WHERE ${REFUNDED})), 0)::bigint`, note: "rupees" },
    { label: "Pending, EMD amt", sql: Prisma.sql`coalesce(round(sum("emdAmt") FILTER (WHERE ${PENDING})), 0)::bigint`, note: "rupees" },
    { label: "Written off, EMD amt", sql: Prisma.sql`coalesce(round(sum("emdAmt") FILTER (WHERE ${WRITTEN_OFF})), 0)::bigint`, note: "rupees" },
  ],
  statsBeside: true,
  // The source lists the newest record first.
  defaultOrder: Prisma.sql`"createdAt" DESC`,
  defaultSort: null,
  tiebreak: Prisma.sql`"id" ASC`,
  defaultSize: 25,
};

const BOM_TEXT: [string, string][] = [
  ["itemCode", "Item code"], ["itemScheduleName", "Item schedule"], ["itemName", "Item name"], ["bomId", "BOM id"], ["bomType", "BOM type"],
  ["sheetTotalDiff", "Sheet total diff"], ["option2Diff", "Option 2 diff"], ["ccvSioplas", "CCV / Sioplas"], ["ccvSioplasDiff", "CCV / Sioplas diff"],
  ["cuTape", "Cu tape"], ["cuTapePlusMinus", "Cu tape +/-"], ["cuTapeDiff", "Cu tape diff"], ["alCu", "Al / Cu"], ["alCuPlusMinus", "Al / Cu +/-"],
  ["alCuDiff", "Al / Cu diff"], ["alloy", "Alloy"], ["alloyPlusMinus", "Alloy +/-"], ["alloyDiff", "Alloy diff"], ["armour", "Armour"],
  ["armourPlusMinus", "Armour +/-"], ["armourDiff", "Armour diff"], ["semicon", "Semicon"], ["semiconPlusMinus", "Semicon +/-"],
  ["semiconDiff", "Semicon diff"], ["insulation", "Insulation"], ["insulationPlusMinus", "Insulation +/-"], ["insulationDiff", "Insulation diff"],
  ["pvcInner", "PVC inner"], ["pvcInnerPlusMinus", "PVC inner +/-"], ["pvcInnerDiff", "PVC inner diff"], ["pvcOuter", "PVC outer"],
  ["pvcOuterPlusMinus", "PVC outer +/-"], ["pvcOuterDiff", "PVC outer diff"], ["pvcOuterInnerDiff", "PVC outer / inner diff"], ["filler", "Filler"],
  ["fillerPlusMinus", "Filler +/-"], ["fillerDiff", "Filler diff"], ["polyt", "Polyt"], ["polytPlusMinus", "Polyt +/-"], ["polytDiff", "Polyt diff"],
  ["rubberCottonTape", "Rubber cotton tape"], ["rubberCottonTapePlusMinus", "Rubber cotton tape +/-"], ["rubberCottonTapeDiff", "Rubber cotton tape diff"],
  ["spclConstruction", "Special construction"], ["spclConstructionPlusMinus", "Special construction +/-"], ["spclConstructionDiff", "Special construction diff"],
  ["finalOutput", "Final output"],
];

const bom: SqlTableDef = {
  name: "tx-bom",
  title: "BOM",
  roles: [],
  source: () => Prisma.sql`(SELECT id, ${Prisma.raw(BOM_TEXT.map(([k]) => `"${k}"`).join(", "))}, ${istDay("updatedAt")} AS "updatedAt" FROM "Bom") t`,
  columns: [
    { key: "id", label: "id", kind: "number", hidden: true },
    ...BOM_TEXT.map(([k, label]) => text(k, label, k === "itemName" || k === "itemScheduleName" ? { wrap: true } : k === "itemCode" ? { copy: true } : {})),
    day("updatedAt", "Updated"),
  ],
  defaultOrder: Prisma.sql`"itemName" ASC NULLS LAST, "bomId" ASC`,
  defaultSort: { key: "itemName", dir: "asc" },
  tiebreak: Prisma.sql`"id" ASC`,
  defaultSize: 25,
};

const typeTests: SqlTableDef = {
  name: "tx-type-tests",
  title: "Type tests",
  roles: [],
  source: () => Prisma.sql`(
    SELECT id, "itemCode", "testCertificateNo",
           CASE WHEN btrim(coalesce("testCertificateUrl", '')) <> '' THEN ${Prisma.raw(fileLine(`coalesce("testCertificateNo", 'Certificate')`, `"testCertificateUrl"`, `"testCertificateUrl"`))} END AS "testCertificateUrl", lab,
           ${istDay("issuedAt")} AS "issuedAt", ${istDay("expiredAt")} AS "expiredAt", validity,
           CASE WHEN "expiredAt" IS NULL THEN NULL WHEN "expiredAt" < now() THEN 'Expired'
                WHEN "expiredAt" <= now() + interval '60 days' THEN 'Expiring in 60 days' ELSE 'Valid' END AS state
    FROM type_tests) t`,
  columns: [
    { key: "id", label: "id", kind: "number", hidden: true },
    text("itemCode", "Item code", { copy: true }),
    text("testCertificateNo", "Test certificate no", { copy: true }),
    text("testCertificateUrl", "Certificate", { format: "files" }),
    text("lab", "Lab"),
    day("issuedAt", "Issued"),
    day("expiredAt", "Expires"),
    text("validity", "Validity"),
    text("state", "Status", { tones: { Expired: "critical", "Expiring in 60 days": "warning", Valid: "good" } }),
  ],
  stats: [
    { label: "Expired", sql: Prisma.sql`count(*) FILTER (WHERE state = 'Expired')::int`, filter: { key: "state", values: ["Expired"] } },
    { label: "Expiring in 60 days", sql: Prisma.sql`count(*) FILTER (WHERE state = 'Expiring in 60 days')::int`, filter: { key: "state", values: ["Expiring in 60 days"] } },
    { label: "Valid", sql: Prisma.sql`count(*) FILTER (WHERE state = 'Valid')::int`, filter: { key: "state", values: ["Valid"] } },
  ],
  statsBeside: true,
  defaultOrder: Prisma.sql`"expiredAt" ASC NULLS LAST`,
  defaultSort: { key: "expiredAt", dir: "asc" },
  tiebreak: Prisma.sql`"id" ASC`,
  defaultSize: 25,
};

export const TX_EMD_TABLES = { "tx-emd": emd, "tx-bom": bom, "tx-type-tests": typeTests } satisfies Record<string, SqlTableDef>;

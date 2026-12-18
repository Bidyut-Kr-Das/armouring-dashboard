// The contract GTP's stored keys and SQL pieces (lib/tender/contract-gtp.ts), kept apart so the tables and the enquiry GTP can use them without the GTP code.
export const CONTRACT_RECORDS_KEY = "contract_gtp_records";
export const decisionsKey = (recordId: string) => `contract_gtp_decisions:${recordId}`;
/** SQL: the gtp_docket ids that are contract GTPs (the enquiry's own GTP never takes one of them). */
export const CONTRACT_RECORD_IDS = `(SELECT v FROM jsonb_each_text(coalesce((SELECT value::jsonb FROM app_setting WHERE key = '${CONTRACT_RECORDS_KEY}'), '{}'::jsonb)) x(k, v))`;

/** SQL, for a contract number `c` and quotation number `q`: the enquiry docket it came from. */
export const LINKED_DOCKET = (c: string, q: string) => `coalesce(
  (SELECT e.docket_no FROM enquiry e WHERE e.deleted_at IS NULL AND ${q} IS NOT NULL AND upper(btrim(e.quotation_no)) = upper(${q}) ORDER BY e.created_at LIMIT 1),
  (SELECT t."docketNumber" FROM "SmartsheetTender" t WHERE upper(btrim(t."contractNo")) = upper(${c}) LIMIT 1))`;


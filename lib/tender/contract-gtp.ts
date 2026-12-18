// Contract GTP (Puja, 18-Dec-26): the same AUTO GTP, made against a contract number on the Contract desk, with the benefit points of
// lib/gtp/auto/benefits.ts. Two links per contract: the GTP itself (app/api/contract/gtp-view) and the list of changes, where each is
// accepted or rejected (app/contract/gtp-changes). The GTP follows the decisions on its own, and its PDF is the copy that goes to the client.
// The contract's lines: the ERP's "SC REPORT" (sheet_snapshot SC_MC_IC). Its tender files: the enquiry docket it came from (its quotation
// number on the enquiry, else the contract number on the Smartsheet row); without one, the GTP is made from the masters and IS only.
// Its record: a gtp_docket row of its own (docket number = that docket, loiNo = the contract), kept apart from the enquiry's in app_setting.
import type { Db } from "./sql.ts";
import type { ErpItem } from "../gtp/auto/sources.ts";
import { splitNameCode } from "../gtp/auto/parse-item.ts";
import { startAutoRun, writeBlock, type AutoJob, type GtpUser } from "../gtp/desk.ts";
import { applyDecisions, type Decision, type Decisions, type Proposal } from "../gtp/auto/benefits.ts";
import type { GtpItem } from "../gtp/auto/draft.ts";

export { CONTRACT_RECORDS_KEY, CONTRACT_RECORD_IDS, decisionsKey, LINKED_DOCKET } from "./contract-gtp-keys.ts";
import { CONTRACT_RECORDS_KEY, decisionsKey, LINKED_DOCKET } from "./contract-gtp-keys.ts";

type Fail = { ok: false; status: number; error: string };
const fail = (error: string, status = 400): Fail => ({ ok: false, status, error });
const UTC_NOW = `(now() AT TIME ZONE 'UTC')`;

/** The contract's lines from the ERP's SC REPORT. */
const LINES = `SELECT btrim(data->>'Contract Number') AS contract, nullif(btrim(data->>'Quotation Number'), '') AS quotation, nullif(btrim(data->>'Customer Name'), '') AS party,
    nullif(btrim(data->>'Party Order No'), '') AS "orderNo", nullif(btrim(data->>'Item Code'), '') AS code, nullif(btrim(data->>'Item Name'), '') AS name, nullif(btrim(data->>'Contract Qty'), '') AS qty, row_no
  FROM sheet_snapshot WHERE sheet_key = 'SC_MC_IC' AND tab_name = 'SC REPORT'`;
async function records(db: Db): Promise<Record<string, string>> {
  const v = (await db.query(`SELECT value FROM app_setting WHERE key = $1`, [CONTRACT_RECORDS_KEY])).rows[0]?.value;
  try { return v ? JSON.parse(v) : {}; } catch { return {}; }
}

/** Generate on a contract row: makes (or reuses) its record and starts the run. */
export async function requestContractGtp(db: Db, user: GtpUser, contract: unknown): Promise<{ ok: true; job: AutoJob; note: string } | Fail> {
  const no = writeBlock(user);
  if (no) return no;
  const asked = String(contract ?? "").trim();
  if (!asked || asked.length > 60) return fail("Missing contract number");
  const lines = (await db.query(`SELECT * FROM (${LINES}) l WHERE upper(contract) = upper($1) ORDER BY row_no`, [asked])).rows;
  if (!lines.length) return fail("This contract is not in the ERP's SC REPORT", 404);
  const head = lines[0], c = String(head.contract); // as the ERP writes it
  const link = (await db.query(`SELECT ${LINKED_DOCKET("$1::text", "$2::text")} AS docket`, [c, head.quotation])).rows[0]?.docket as string | null;
  const enquiry = link ? (await db.query(`SELECT utility, party_name FROM enquiry WHERE docket_no = $1 AND deleted_at IS NULL`, [link])).rows[0] : null;
  const utility = enquiry?.utility ?? (link ? (await db.query(`SELECT "utility" FROM gtp_docket WHERE "docketNumber" = $1 AND "utility" IS NOT NULL LIMIT 1`, [link])).rows[0]?.utility : null) ?? null;

  const map = await records(db);
  let recordId = map[c];
  if (recordId && !(await db.query(`SELECT 1 FROM gtp_docket WHERE "id" = $1`, [recordId])).rows.length) recordId = "";
  if (!recordId) {
    recordId = (await db.query(
      `INSERT INTO gtp_docket ("id", "docketNumber", "utility", "partyName", "loiNo", "createdAt", "updatedAt") VALUES (gen_random_uuid()::text, $1, $2, $3, $4, ${UTC_NOW}, ${UTC_NOW}) RETURNING "id"`,
      [link ?? c, utility, enquiry?.party_name ?? head.party ?? null, c])).rows[0].id as string;
    await db.query(`INSERT INTO app_setting (key, value) VALUES ($1, jsonb_build_object($2::text, $3::text)::text)
      ON CONFLICT (key) DO UPDATE SET value = (app_setting.value::jsonb || jsonb_build_object($2::text, $3::text))::text`, [CONTRACT_RECORDS_KEY, c, recordId]);
  }

  // The contract's own items; the enquiry line of the same code gives its construction words.
  const words = link ? (await db.query(`SELECT propose_erp_item, conductor, armouring, voltage_grade, std_length::text AS std_length FROM enquiry_item WHERE docket_no = $1 AND deleted_at IS NULL`, [link])).rows : [];
  const seen = new Set<string>();
  const items: ErpItem[] = [];
  for (const l of lines) {
    const code = String(l.code ?? "").toUpperCase();
    if (!code || seen.has(code)) continue;
    seen.add(code);
    const w = words.find((x) => splitNameCode(String(x.propose_erp_item ?? "")).code.toUpperCase() === code);
    items.push({ ref: `SC REPORT row ${l.row_no}`, partyItemName: l.name ?? "", erpName: l.name ?? "", erpCode: code, conductor: w?.conductor ?? "", armouring: w?.armouring ?? "",
      voltage: w?.voltage_grade ?? "", stdLength: w?.std_length ?? "", qty: l.qty ?? "", unit: "" });
  }
  if (!items.length) return fail("This contract has no item codes in the SC REPORT", 409);
  const started = await startAutoRun(db, user, recordId, { items });
  if (!started.ok) return started;
  if (!started.job) return fail("The GTP of this contract is already being made: wait for it to finish", 409);
  return { ok: true, job: started.job, note: link ? `Contract GTP started; tender files from docket ${link}` : "Contract GTP started; no enquiry docket found, so no tender file is read" };
}

export async function readDecisions(db: Db, recordId: string): Promise<Decisions> {
  const v = (await db.query(`SELECT value FROM app_setting WHERE key = $1`, [decisionsKey(recordId)])).rows[0]?.value;
  try { return v ? JSON.parse(v) : {}; } catch { return {}; }
}

/** Is this record a contract GTP? */
export async function isContractRecord(db: Db, recordId: string) {
  return Object.values(await records(db)).includes(recordId);
}

/** Accept or reject one change (or undo, with null). Kept in app_setting and in audit_log. */
export async function decide(db: Db, user: GtpUser, recordId: string, proposalId: string, choice: Decision | null): Promise<{ ok: true } | Fail> {
  const no = writeBlock(user);
  if (no) return no;
  if (!(await isContractRecord(db, recordId))) return fail("Not a contract GTP", 404);
  const run = await latestContractRun(db, recordId);
  if (!run?.proposals.some((p) => p.id === proposalId)) return fail("This change is not in the newest GTP of the contract", 404);
  const key = decisionsKey(recordId);
  if (choice) await db.query(`INSERT INTO app_setting (key, value) VALUES ($1, jsonb_build_object($2::text, $3::jsonb)::text)
      ON CONFLICT (key) DO UPDATE SET value = (app_setting.value::jsonb || jsonb_build_object($2::text, $3::jsonb))::text`,
    [key, proposalId, JSON.stringify({ choice, by: user!.email, at: new Date().toISOString() })]);
  else await db.query(`UPDATE app_setting SET value = (value::jsonb - $2::text)::text WHERE key = $1`, [key, proposalId]);
  await db.query(`INSERT INTO audit_log (actor, action, table_name, pk, changes) VALUES ($3, 'UPDATE', 'contract_gtp', $1, $2::jsonb)`,
    [recordId, JSON.stringify({ proposal: proposalId, choice: choice ?? "undecided" }), user!.email]).catch(() => {});
  return { ok: true };
}

export type ContractRun = { contract: string; docket: string; party: string; utility: string; at: string; items: GtpItem[]; proposals: Proposal[]; notes: string[] };
export async function latestContractRun(db: Db, recordId: string): Promise<ContractRun | null> {
  const r = (await db.query(
    `SELECT d."loiNo" AS contract, d."docketNumber" AS docket, d."partyName" AS party, d."utility", r."result", to_char(r."createdAt", 'DD Mon YYYY') AS at
       FROM gtp_auto_run r JOIN gtp_docket d ON d."id" = r."recordId" WHERE r."recordId" = $1 AND r."status" = 'done' ORDER BY r."createdAt" DESC LIMIT 1`, [recordId])).rows[0];
  if (!r) return null;
  const res = typeof r.result === "string" ? JSON.parse(r.result) : r.result;
  return { contract: r.contract ?? "", docket: r.docket ?? "", party: r.party ?? "", utility: r.utility ?? "", at: r.at ?? "",
    items: Array.isArray(res?.items) ? res.items : [], proposals: Array.isArray(res?.proposals) ? res.proposals : [], notes: Array.isArray(res?.notes) ? res.notes : [] };
}

/** The GTP of the contract as shown (pending changes highlighted) or as sent (pending ones at their original value). */
export async function contractGtp(db: Db, recordId: string, mode: "proposed" | "original") {
  const run = await latestContractRun(db, recordId);
  if (!run) return null;
  const decisions = await readDecisions(db, recordId);
  const waiting = run.proposals.filter((p) => !decisions[p.id]).length;
  return { ...run, items: applyDecisions(run.items, run.proposals, decisions, mode), waiting };
}

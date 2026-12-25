// GTP Manager and GTP Executive (Deepak, 22-Dec-26), the same way as the CSD Manager (lib/tender/csd-manager.ts):
// the GTP is never checked by the one who made it.
// - The GTP Manager first fixes the GTP's type (Tender / Quotation, Approval, Production floor, Indicative; rules in
//   claude/GTP_VALUE_SOURCE_RULE.md) and asks, in one clarification token, every value the Executive's draft left without a source.
// - The GTP Executive is the AUTO GTP run (lib/gtp/auto/run.ts through startAutoRun): the Manager instructs it when the docket has
//   no finished draft yet.
// - The Manager checks the draft against its checklist and releases it only when every point passes (RELEASED), else SENT BACK.
// - Every mistake found is added to the checklist (gtp_check_item), so it is checked every time after.
// First test case: ENQ-21909-25-26 (JBVNL 3C x 300 sq mm 33 kV), compared with Sunilji's real GTP on 22-Dec-26.
import type { Db } from "../tender/sql.ts";
import type { GtpItem, GtpValue, SourceType } from "./auto/draft.ts";
import { startAutoRun, writeBlock, type AutoJob, type GtpUser } from "./desk.ts";
import { researchPrompt } from "../research/manager.ts";
import { ensureManagerSchema } from "./manager-schema.ts";

export const GTP_TYPES = ["Tender / Quotation", "Approval", "Production floor", "Indicative"] as const;
export type GtpType = (typeof GTP_TYPES)[number];

/** The Manager's answers: the GTP type, and values for rows the draft left without a source, keyed `<item index>:<param>`. */
export interface GtpAnswers { type?: GtpType; values?: Record<string, string>; blankOk?: string[];
  /** Referred standards whose copy the person has confirmed is in hand (rule D4), e.g. "ASTM D2863". */
  standards?: string[] }
export interface GtpQuestion { key: string; question: string; why: string; choices?: readonly string[];
  /** AI Research Manager: a prompt an employee may run in an outside AI tool to find where the answer is (never the value itself). */
  prompt?: string }
export interface GtpCheck { id: string; check: string; pass: boolean | null; note: string }

/** Sources a Tender / Quotation GTP may not use (rule A1, Puja 18-Dec-26): the party's documents and IS only. */
const NOT_FOR_TENDER: SourceType[] = ["LASER_PRACTICE", "SPEC_MASTER", "ERP", "BOM", "SFG", "TYPE_TEST"];
const valueKey = (i: number, v: GtpValue) => `${i}:${v.param || v.sl}`;

/** Every question still open, asked together. Empty: the draft may be checked. */
export function gtpQuestions(items: GtpItem[], a: GtpAnswers): GtpQuestion[] {
  const q: GtpQuestion[] = [];
  const refs = [...allowedIs(items)];
  if (!a.type) q.push({ key: "type", question: "Which GTP is this?", why: "each type has its own rules (sec. A, B and the proposed C / D)", choices: GTP_TYPES });
  // rule D4: a standard the party refers to, whose text we do not hold, is asked for (base cable IS are held)
  for (const std of allowedIs(items)) if (!BASE_IS.includes(std) && !a.standards?.includes(std))
    q.push({ key: `standards.${std}`, question: `Copy of ${std} needed: attach it or confirm it is in hand`, why: "the party's documents refer to it; values are taken only from standards we can read (rule D4)", choices: ["In hand"], prompt: researchPrompt({ kind: "standard", standard: std }) });
  items.forEach((it, i) => it.values.forEach((v) => {
    const k = valueKey(i, v);
    if (v.status !== "MISSING" || a.values?.[k]?.trim() || a.blankOk?.includes(k)) return;
    q.push({ key: `values.${k}`, question: `${it.erpCode || it.title}: ${v.particulars}${v.unit ? ` (${v.unit})` : ""}?`,
      why: v.flag || "no source in the party's documents or IS; give the value, or leave it blank and flagged",
      prompt: researchPrompt({ kind: "value", what: v.particulars, unit: v.unit || undefined, cable: it.title || it.erpCode, standards: refs, why: v.flag || undefined }) });
  }));
  return q;
}

/** The draft with the token's answers written in, each marked as answered (never as a tender or IS value). */
export function applyAnswers(items: GtpItem[], a: GtpAnswers, by: string): GtpItem[] {
  return items.map((it, i) => ({ ...it, values: it.values.map((v) => {
    const ans = a.values?.[valueKey(i, v)]?.trim();
    if (ans) return { ...v, value: ans, sourceType: "CONSTANT" as const, sourceRef: `Answered in the GTP Manager's token by ${by}`, status: "OK" as const, flag: undefined };
    if (v.status === "MISSING" && a.blankOk?.includes(valueKey(i, v))) return { ...v, flag: v.flag || "Left blank by decision in the GTP Manager's token" };
    return v;
  }) }));
}

/** The harness the Executive's draft must stay inside (Deepak, 22-Dec-26, rules D1-D3):
 *  - Standards: only the standards the party's documents refer to (IS, IEC, ASTM, BS, EN, ...), plus the cable IS they rest on;
 *    every standard-based value cites its standard (correction by Deepak, 22-Dec-26: not IS only, whatever the spec refers to).
 *  - Economy: a row that changes the price (armour, screens, tapes, filler, sheaths, insulation, drum length, weights) and that the
 *    party does not fix takes the lowest value the IS allows or a calculation, never a habit figure. */
export const BASE_IS = ["IS 7098", "IS 8130", "IS 3975", "IS 5831", "IS 10810", "IS 10418", "IS 3961", "IS 1554", "IS 398", "IS 694"];
export const COMMERCIAL = /armou?r|strip|wire|screen|tape|filler|sheath|insulation|drum|length|weight/i;
/** Standards named in a text, as "IS 7098", "ASTM D2863", "IEC 60754" ... */
const isNumbers = (t: string | undefined) => [...(t ?? "").matchAll(/\b(IS|IEC|ASTM|BS|EN|IEEE|ANSI|DIN|NEMA|ICEA|SS|UL)\s*[:\-]?\s*([A-Z]?\s?\d{2,6})/g)]
  .map((m) => `${m[1].toUpperCase()} ${m[2].replace(/\s+/g, "")}`);
/** The standards a draft may use: the base set plus every standard the party's documents name in the draft. */
export function allowedIs(items: GtpItem[]): Set<string> {
  const set = new Set(BASE_IS);
  for (const it of items) for (const v of it.values)
    if (v.sourceType === "TENDER" || v.sourceType === "UTILITY_SPEC" || v.tenderValue) for (const n of [...isNumbers(v.sourceRef), ...isNumbers(v.tenderRef), ...isNumbers(v.tenderValue), ...isNumbers(v.value)]) set.add(n);
  return set;
}

const isCompany = (v: GtpValue) => /manufactur|emboss|marking|identification/i.test(`${v.param} ${v.particulars}`);

/** The checklist's fixed points (claude/GTP_MANAGER.md). Each failed point names the rows. */
export function checkGtp(type: GtpType, items: GtpItem[]): GtpCheck[] {
  const rows = items.flatMap((it) => it.values.map((v) => ({ it, v })));
  const name = (x: { it: GtpItem; v: GtpValue }) => `${x.it.erpCode || x.it.title} row ${x.v.sl || x.v.param}`;
  const add = (id: string, check: string, bad: { it: GtpItem; v: GtpValue }[], why: string): GtpCheck =>
    ({ id, check, pass: bad.length === 0, note: bad.length ? `${why}: ${bad.slice(0, 8).map(name).join("; ")}${bad.length > 8 ? ` and ${bad.length - 8} more` : ""}` : "" });
  const r: GtpCheck[] = [];
  r.push(add("company", "Company name is \"Laser Power & Infra Limited\" (not Ltd, Pvt or Laser Electric)",
    rows.filter((x) => isCompany(x.v) && /laser/i.test(x.v.value) && (/laser\s+electric/i.test(x.v.value) || /\b(ltd|pvt)\b\.?/i.test(x.v.value) || !/limited/i.test(x.v.value))),
    "wrong company name"));
  r.push(add("source", "Every value given has a source", rows.filter((x) => x.v.value.trim() && !x.v.sourceType), "value with no source"));
  r.push(add("missing", "Every row left blank is flagged", rows.filter((x) => x.v.status === "MISSING" && !x.v.value.trim() && !x.v.flag), "blank and not flagged"));
  if (type === "Tender / Quotation") {
    r.push(add("tenderSources", "Only the party's documents and IS are used (rule A1)", rows.filter((x) => x.v.value.trim() && x.v.sourceType && NOT_FOR_TENDER.includes(x.v.sourceType)), "taken from a master or Laser practice"));
    r.push(add("tenderExact", "The party's table value is copied exactly (rules A2, A3)",
      rows.filter((x) => x.v.tenderValue?.trim() && x.v.value.trim() && x.v.value.trim() !== x.v.tenderValue.trim() && x.v.status !== "FLAGGED"), "differs from the party's value"));
  }
  const allowed = allowedIs(items);
  r.push(add("isScope", "Every standard-based value cites a standard the party's documents refer to (IS, IEC, ASTM ...; harness, rule D2)",
    rows.filter((x) => x.v.sourceType === "IS" && x.v.value.trim() && (isNumbers(x.v.sourceRef).length === 0 || isNumbers(x.v.sourceRef).some((n) => !allowed.has(n)))),
    "standard not cited, or one the party does not refer to"));
  r.push(add("economy", "Price-bearing rows the party does not fix use the referred standard's minimum or a calculation (rules D1, D3)",
    rows.filter((x) => COMMERCIAL.test(`${x.v.param} ${x.v.particulars}`) && x.v.value.trim() && !x.v.tenderValue?.trim() && x.v.sourceType && !["IS", "CALC", "TENDER", "UTILITY_SPEC", "CONSTANT"].includes(x.v.sourceType)),
    "habit or master value on a price-bearing row"));
  r.push(add("percent", "Tolerances and variations written as per cent, not as a fraction",
    rows.filter((x) => /toleran|variation/i.test(x.v.particulars) && /^[-+±]?\s*0\.\d+$/.test(x.v.value.trim())), "written as a fraction (e.g. -0.02 for -2%)"));
  return r;
}

type TokenRow = { id: string; record_id: string; docket_no: string; gtp_type: string | null; status: string; questions: GtpQuestion[]; answers: GtpAnswers; checks: GtpCheck[] | null; run_id: string | null; note: string | null };
export type GtpManagerResult =
  | { ok: true; stage: "TOKEN" | "RELEASED" | "SENT BACK"; token: TokenRow; checks?: GtpCheck[] }
  | { ok: true; stage: "EXECUTIVE"; job: AutoJob | null; note: string }
  | { ok: false; status: number; error: string };

const clean = (a: unknown): GtpAnswers => {
  const x = (a ?? {}) as Record<string, unknown>;
  const type = (GTP_TYPES as readonly string[]).includes(String(x.type)) ? (x.type as GtpType) : undefined;
  const values: Record<string, string> = {};
  for (const [k, v] of Object.entries((x.values as Record<string, unknown>) ?? {})) if (/^\d+:[\w.-]{1,60}$/.test(k) && typeof v === "string" && v.trim()) values[k] = v.trim().slice(0, 300);
  const blankOk = Array.isArray(x.blankOk) ? x.blankOk.filter((k): k is string => typeof k === "string" && /^\d+:[\w.-]{1,60}$/.test(k)).slice(0, 300) : [];
  const standards = Array.isArray(x.standards) ? x.standards.filter((k): k is string => typeof k === "string" && /^[A-Z]{2,5} [A-Z0-9]{2,8}$/.test(k)).slice(0, 50) : [];
  return { type, values, blankOk, standards };
};

/** The GTP Manager on one GTP docket record: asks (token), instructs the Executive, or checks the draft. */
export async function gtpManager(db: Db, user: GtpUser, recordId: unknown, answersIn: unknown): Promise<GtpManagerResult> {
  await ensureManagerSchema((q) => db.query(q));
  const no = writeBlock(user);
  if (no) return no;
  if (!recordId || typeof recordId !== "string") return { ok: false, status: 400, error: "Missing recordId" };
  const rec = (await db.query(`SELECT "id", "docketNumber" FROM gtp_docket WHERE "id" = $1`, [recordId])).rows[0];
  if (!rec) return { ok: false, status: 404, error: "GTP record not found" };
  const last = (await db.query(`SELECT answers FROM gtp_token WHERE record_id = $1 ORDER BY id DESC LIMIT 1`, [recordId])).rows[0];
  const prev = clean(last?.answers), now = clean(answersIn);
  const answers: GtpAnswers = { type: now.type ?? prev.type, values: { ...prev.values, ...now.values }, blankOk: [...new Set([...(prev.blankOk ?? []), ...(now.blankOk ?? [])])],
    standards: [...new Set([...(prev.standards ?? []), ...(now.standards ?? [])])] };

  const run = (await db.query(`SELECT "id", "result" FROM gtp_auto_run WHERE "recordId" = $1 AND "status" = 'done' ORDER BY "createdAt" DESC LIMIT 1`, [recordId])).rows[0];
  if (!run) {
    // no draft yet: the Manager instructs the GTP Executive (AUTO GTP); the caller runs the job after the response
    const started = await startAutoRun(db, user, recordId);
    if (!started.ok) return started;
    return { ok: true, stage: "EXECUTIVE", job: started.job, note: "No draft yet: the GTP Executive (AUTO GTP) was asked to make it. Ask the Manager again when it is done." };
  }
  const draft = ((run.result as { items?: GtpItem[] } | null)?.items ?? []) as GtpItem[];
  const questions = gtpQuestions(draft, answers);
  const save = async (status: string, extra: { checks?: GtpCheck[]; note?: string } = {}) => (await db.query(
    `INSERT INTO gtp_token (record_id, docket_no, gtp_type, status, questions, answers, checks, run_id, note, raised_by)
     VALUES ($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7::jsonb,$8,$9,$10)
     RETURNING id::text, record_id, docket_no, gtp_type, status, questions, answers, checks, run_id, note`,
    [recordId, rec.docketNumber, answers.type ?? null, status, JSON.stringify(questions), JSON.stringify(answers), extra.checks ? JSON.stringify(extra.checks) : null, run.id, extra.note ?? null, user!.email])).rows[0] as TokenRow;
  if (questions.length) return { ok: true, stage: "TOKEN", token: await save("OPEN", { note: `${questions.length} ${questions.length === 1 ? "question" : "questions"} to answer before the GTP is checked` }) };

  const checks = checkGtp(answers.type!, applyAnswers(draft, answers, user!.email!));
  for (const c of (await db.query(`SELECT id::text, text FROM gtp_check_item WHERE active ORDER BY id`)).rows) checks.push({ id: `learned-${c.id}`, check: c.text, pass: null, note: "check on the GTP" });
  const failed = checks.filter((c) => c.pass === false);
  const stage = failed.length ? "SENT BACK" : "RELEASED";
  const note = failed.length ? `Sent back to the GTP Executive: ${failed.map((c) => c.check).join("; ")}` : `Released: every automatic check passed${checks.some((c) => c.pass === null) ? "; tick the learned points on the GTP" : ""}`;
  return { ok: true, stage, token: await save(stage, { checks, note }), checks };
}

/** A mistake found on a GTP becomes a point of the Manager's checklist (Deepak, 22-Dec-26). */
export async function addGtpCheckItem(db: Db, user: GtpUser, text: unknown, tokenId?: unknown) {
  await ensureManagerSchema((q) => db.query(q));
  const no = writeBlock(user);
  if (no) return no;
  const t = typeof text === "string" ? text.trim().slice(0, 300) : "";
  if (!t) return { ok: false as const, status: 400, error: "Write the mistake" };
  const row = (await db.query(`INSERT INTO gtp_check_item (text, added_by, from_token) VALUES ($1,$2,$3) RETURNING id::text, text`,
    [t, user!.email, tokenId && /^\d+$/.test(String(tokenId)) ? String(tokenId) : null])).rows[0];
  return { ok: true as const, item: row };
}

/** The record's latest token and the Manager's learned checklist points. */
export async function gtpManagerState(db: Db, recordId: string) {
  await ensureManagerSchema((q) => db.query(q));
  const token = (await db.query(`SELECT id::text, record_id, docket_no, gtp_type, status, questions, answers, checks, run_id, note, raised_at FROM gtp_token WHERE record_id = $1 ORDER BY id DESC LIMIT 1`, [recordId])).rows[0] ?? null;
  const learned = (await db.query(`SELECT id::text, text, added_by, added_at FROM gtp_check_item WHERE active ORDER BY id`)).rows;
  return { token, learned };
}

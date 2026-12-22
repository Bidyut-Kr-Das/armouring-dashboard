// CSD Manager and CSD Executive (Deepak, 22-Dec-26; claude/CSD_MANAGER.md in the LASER – Costing & BOM project).
// The drawing is never checked by the one who made it:
// - the CSD Manager asks every question first, together, in one clarification token (drawing number, colour or black and white,
//   with or without dimensions, party or internal copy, and every value the GTP / spec leaves open); nothing is drawn until the
//   token is answered;
// - then it instructs the CSD Executive (the drawing generator, lib/tender/csd.ts through requestItemDocument) to draw;
// - then it checks the drawing against its checklist, releases it only when every point passes, and sends it back otherwise;
// - every mistake found is added to its checklist (csd_check_item), so the same mistake is checked every time after.
import type { Db } from "./sql.ts";
import type { GtpUser } from "../gtp/desk.ts";
import { splitNameCode } from "../gtp/auto/parse-item.ts";
import { csdSpec, csdSvg, sheathHex, CSD_FIELDS, type CsdInputs, type CsdKey, type CsdPicture, type CsdSpec } from "./csd.ts";
import { requestItemDocument } from "./item-docs.ts";

export const COLOUR_CHOICES = ["Colour", "Black and white"] as const;
export const DIMENSION_CHOICES = ["With dimensions", "Without dimensions"] as const;
export const COPY_CHOICES = ["Party copy", "Internal copy"] as const;
export const FILLER_CHOICES = ["Solid", "Hollow"] as const;

/** The Manager's own questions and the values typed for the drawing. */
export interface CsdAnswers {
  drgNo?: string;
  colour?: (typeof COLOUR_CHOICES)[number];
  dimensions?: (typeof DIMENSION_CHOICES)[number];
  copy?: (typeof COPY_CHOICES)[number];
  fillerType?: (typeof FILLER_CHOICES)[number];
  /** Values for the drawing's fields (what the GTP / spec gives), by field. */
  values?: CsdInputs;
}
export interface CsdQuestion { key: string; question: string; why: string; choices?: readonly string[] }

/** Fields whose blank value is a question for the token: every value the drawing needs that no source gave. */
const VALUE_FIELDS: CsdKey[] = ["conductorDia", "condScreen", "insThk", "insScreen", "metalScreen", "innerThk", "armour", "outerThk", "outerMaterial", "outerColour"];
const label = (k: CsdKey) => CSD_FIELDS.find(([x]) => x === k)![1];
const isHt = (spec: CsdSpec) => (parseFloat(spec.kv.value.replace(/^.*\//, "")) || parseFloat(spec.kv.value) || 0) > 3.3;

/** Every question still open, asked together (Deepak, 22-Dec-26). Empty: the Executive may be instructed. */
export function managerQuestions(spec: CsdSpec, a: CsdAnswers): CsdQuestion[] {
  const q: CsdQuestion[] = [];
  const typed = a.values ?? {};
  if (!a.drgNo?.trim()) q.push({ key: "drgNo", question: "What should the drawing number be?", why: "printed in the title block's DRG NO. box" });
  if (!a.colour) q.push({ key: "colour", question: "Colour or black and white?", why: "decides how the layers are drawn", choices: COLOUR_CHOICES });
  if (!a.dimensions) q.push({ key: "dimensions", question: "With dimensions or without dimensions?", why: "with: each layer's thickness and the overall diameter; without: layer names only", choices: DIMENSION_CHOICES });
  if (!a.copy) q.push({ key: "copy", question: "Party copy or internal copy?", why: "the party copy carries only what the party's format asks for", choices: COPY_CHOICES });
  const cores = Math.ceil(parseFloat(spec.cores.value) || 1);
  if (cores > 1 && !a.fillerType) q.push({ key: "fillerType", question: "Filler: solid or hollow?", why: "hollow filler only where the spec / GTP does not ask for solid, and the type test covers it", choices: FILLER_CHOICES });
  for (const k of VALUE_FIELDS) {
    if (typed[k]?.trim() || spec[k].value) continue;
    if (!isHt(spec) && (k === "condScreen" || k === "insScreen" || k === "metalScreen")) continue;   // no screens below 3.3 kV
    if (k === "armour" && /none/i.test(spec.armour.value)) continue;
    const why = k === "outerColour" ? "the outer sheath is drawn exactly in the colour the GTP gives; never from habit"
      : k === "outerMaterial" ? "the GTP / spec gives no outer sheath material" : "the GTP / spec gives no value and IS does not fix it";
    q.push({ key: `values.${k}`, question: `${label(k)}?`, why });
  }
  return q;
}

export interface CheckResult { id: string; check: string; pass: boolean | null; note: string }
/** The checklist's fixed points (claude/CSD_MANAGER.md sec. 6); the drawing itself is checked, not the code that made it. */
export function checkDrawing(spec: CsdSpec, pic: CsdPicture, a: CsdAnswers, item: string, drawn: { title: string; complete: boolean; missing: string[] }): CheckResult[] {
  const r: CheckResult[] = [];
  const add = (id: string, check: string, pass: boolean, note: string) => r.push({ id, check, pass, note: pass ? "" : note });
  add("title", "Title is the ERP item name", drawn.title.includes(item), `title "${drawn.title}" is not "${item}"`);
  const need = ["conductor", "insulation", ...(pic.cores > 1 ? ["identification tape", "filler"] : []), "inner sheath", "outer sheath"];
  const lacking = need.filter((l) => !pic.layers.includes(l));
  add("layers", "Every layer present, in order", lacking.length === 0, `missing: ${lacking.join(", ")}`);
  add("values", "Every value has a source (nothing left blank)", drawn.complete, `to be filled: ${drawn.missing.join(", ")}`);
  const wantColour = a.values?.outerColour?.trim() || spec.outerColour.value;
  add("sheathColour", "Outer sheath in the colour the GTP gives", !!wantColour && pic.outerColour === wantColour && (!pic.colour || !!sheathHex(wantColour)),
    !wantColour ? "no outer sheath colour given" : !sheathHex(wantColour) ? `colour "${wantColour}" is not a colour the drawing knows` : `drawn "${pic.outerColour}", GTP "${wantColour}"`);
  if (pic.cores > 1) add("filler", "Filler: black, 3 in each outer gap, on a light ground", pic.fillersPerGap === 3, `${pic.fillers} fillers for ${pic.cores} gaps (3 in each gap wanted)`);
  add("cores", "Cores touching each other", pic.coresTouch, "cores are not touching");
  add("drgNo", "Drawing number as asked, in its own box", !!pic.drgNo && (!a.drgNo || pic.drgNo === a.drgNo.trim()), `drawing number "${pic.drgNo}", asked "${a.drgNo ?? ""}"`);
  add("colourMode", "Colour or black and white as asked", pic.colour === (a.colour !== "Black and white"), `drawn ${pic.colour ? "in colour" : "in black and white"}, asked ${a.colour}`);
  return r;
}

type TokenRow = { id: string; item_id: string; docket_no: string; status: string; questions: CsdQuestion[]; answers: CsdAnswers; checks: CheckResult[] | null; document_id: string | null; note: string | null };
export type ManagerResult =
  | { ok: true; stage: "TOKEN"; token: TokenRow }
  | { ok: true; stage: "RELEASED" | "SENT BACK"; token: TokenRow; documentId: string; checks: CheckResult[]; format: "dimensioned" | "pictorial" }
  | { ok: false; status: number; error: string };

const clean = (a: unknown): CsdAnswers => {
  const x = (a ?? {}) as Record<string, unknown>, s = (v: unknown, n = 80) => (typeof v === "string" && v.trim() ? v.trim().slice(0, n) : undefined);
  const pick = <T extends readonly string[]>(v: unknown, from: T) => (from as readonly string[]).includes(String(v)) ? (v as T[number]) : undefined;
  const values: CsdInputs = {};
  for (const [k] of CSD_FIELDS) { const v = s((x.values as Record<string, unknown> | undefined)?.[k]); if (v) values[k] = v; }
  return { drgNo: s(x.drgNo, 60), colour: pick(x.colour, COLOUR_CHOICES), dimensions: pick(x.dimensions, DIMENSION_CHOICES), copy: pick(x.copy, COPY_CHOICES), fillerType: pick(x.fillerType, FILLER_CHOICES), values };
};

/** The CSD Manager on one item line: asks (token), or instructs the Executive and checks the drawing. */
export async function csdManager(db: Db, user: GtpUser, itemId: unknown, answersIn: unknown): Promise<ManagerResult> {
  if (!user?.email) return { ok: false, status: 401, error: "Sign in first" };
  if (itemId == null || !/^\d+$/.test(String(itemId))) return { ok: false, status: 400, error: "Missing item line" };
  const line = (await db.query(`SELECT i.id::text, i.docket_no, i.propose_erp_item, i.party_item_name FROM enquiry_item i JOIN enquiry e ON e.docket_no = i.docket_no
     WHERE i.id::text = $1 AND i.deleted_at IS NULL AND e.deleted_at IS NULL`, [String(itemId)])).rows[0];
  if (!line) return { ok: false, status: 404, error: "Item line not found" };
  const { name } = splitNameCode(String(line.propose_erp_item ?? line.party_item_name ?? ""));
  // answers build on the line's last token, so a person answers only what is still open
  const last = (await db.query(`SELECT answers FROM csd_token WHERE item_id = $1::bigint ORDER BY id DESC LIMIT 1`, [line.id])).rows[0];
  const prev = clean(last?.answers), now = clean(answersIn);
  const answers: CsdAnswers = { ...prev, ...Object.fromEntries(Object.entries(now).filter(([k, v]) => k !== "values" && v !== undefined)), values: { ...prev.values, ...now.values } };
  const spec = csdSpec(name, answers.values ?? {});
  const questions = managerQuestions(spec, answers);
  const save = async (status: string, extra: { checks?: CheckResult[]; documentId?: string; note?: string } = {}) => (await db.query(
    `INSERT INTO csd_token (item_id, docket_no, status, questions, answers, checks, document_id, note, raised_by) VALUES ($1::bigint,$2,$3,$4::jsonb,$5::jsonb,$6::jsonb,$7,$8,$9)
     RETURNING id::text, item_id::text, docket_no, status, questions, answers, checks, document_id, note`,
    [line.id, line.docket_no, status, JSON.stringify(questions), JSON.stringify(answers), extra.checks ? JSON.stringify(extra.checks) : null, extra.documentId ?? null, extra.note ?? null, user.email])).rows[0] as TokenRow;
  if (questions.length) return { ok: true, stage: "TOKEN", token: await save("OPEN", { note: `${questions.length} ${questions.length === 1 ? "question" : "questions"} to answer before the CSD is drawn` }) };

  // instruct the CSD Executive
  const opts = { colour: answers.colour !== "Black and white", drgNo: answers.drgNo };
  const made = await requestItemDocument(db, user, line.id, "CSD", answers.values, opts);
  if (!made.ok) return made;
  const format = answers.dimensions === "Without dimensions" ? "pictorial" : "dimensioned";
  const drawn = csdSvg(spec, { docket: line.docket_no, item: name, date: new Date().toISOString().slice(0, 10) }, format, opts);
  const title = `CSD FOR- ${name}`;
  const checks = checkDrawing(spec, drawn.picture, answers, name, { title, complete: drawn.complete || format === "pictorial", missing: drawn.missing });
  // the points the Manager added after a mistake: a person ticks them on the drawing (pass null until then)
  for (const c of (await db.query(`SELECT id::text, text FROM csd_check_item WHERE active ORDER BY id`)).rows) checks.push({ id: `learned-${c.id}`, check: c.text, pass: null, note: "check on the drawing" });
  const failed = checks.filter((c) => c.pass === false);
  const stage = failed.length ? "SENT BACK" : "RELEASED";
  const note = failed.length ? `Sent back to the CSD Executive: ${failed.map((c) => c.check).join("; ")}` : `Released: every automatic check passed${checks.some((c) => c.pass === null) ? "; tick the learned points on the drawing" : ""}`;
  const token = await save(stage, { checks, documentId: made.documentId, note });
  return { ok: true, stage, token, documentId: made.documentId, checks, format };
}

/** A mistake found on a CSD becomes a point of the Manager's checklist, so it is checked every time after (Deepak, 22-Dec-26). */
export async function addCheckItem(db: Db, user: GtpUser, text: unknown, tokenId?: unknown) {
  if (!user?.email) return { ok: false as const, status: 401, error: "Sign in first" };
  const t = typeof text === "string" ? text.trim().slice(0, 300) : "";
  if (!t) return { ok: false as const, status: 400, error: "Write the mistake" };
  const row = (await db.query(`INSERT INTO csd_check_item (text, added_by, from_token) VALUES ($1,$2,$3) RETURNING id::text, text`, [t, user.email, tokenId && /^\d+$/.test(String(tokenId)) ? String(tokenId) : null])).rows[0];
  return { ok: true as const, item: row };
}

/** The line's latest token and the Manager's checklist. */
export async function managerState(db: Db, itemId: string) {
  const token = (await db.query(`SELECT id::text, item_id::text, docket_no, status, questions, answers, checks, document_id, note, raised_at FROM csd_token WHERE item_id::text = $1 ORDER BY id DESC LIMIT 1`, [itemId])).rows[0] ?? null;
  const learned = (await db.query(`SELECT id::text, text, added_by, added_at FROM csd_check_item WHERE active ORDER BY id`)).rows;
  return { token, learned };
}

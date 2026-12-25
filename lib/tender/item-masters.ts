// The item documents master (Puja, 25-Dec-26: "on the basis of the item list master, make every item's GTP to all possible standards,
// its CSD and drum drawing, attached in a master, so reference is easy"; "drum drawing master too"). For every active ERP item that is
// a cable or a conductor:
//   - standard CSD: Laser's uploaded standard CSD where it is valid (lib/tender/standard); else the app draws it (IS 7098 / IS 398
//     values from the item's name) and keeps it in the drawing library under the docket "STANDARD";
//   - standard drum drawing: the item's standard drum (STD DRUM MAP) or the smallest drum that holds its standard length;
//   - standard GTP: an AUTO GTP of the item with no tender (record "STD-<code>"): IS tables, Laser practice and the ERP / BOM only, so no
//     tender file is read and no AI is paid for.
// The drum drawing master: the GA drawing of every drum size in the drum cost master (STD DRUM COST), wooden and steel, made once.
// One batch at a time (a 4.5-minute claim); an item whose documents are all made is passed over.
import type { Db } from "./sql.ts";
import type { AutoJob } from "../gtp/desk.ts";
import { startAutoRun } from "../gtp/desk.ts";
import { parseItem } from "../gtp/auto/parse-item.ts";
import { csdPlan, ddPlan } from "./item-docs.ts";
import { saveDrawing } from "./drawing-library.ts";
import { drumGa, drumKey, drumMasters, drumSvg, type DrumFit } from "./drum-drawing.ts";
import { standardCsd } from "./standard/index.ts";
import { AUTO_USER } from "./pending-docs.ts";
import { GTP_RULES } from "../gtp/auto/run.ts";

const JOB = "item-masters";
export const STANDARD_DOCKET = "STANDARD";
export const stdRecord = (code: string) => `STD-${code.toUpperCase()}`;

/** A cable, an AB cable or a bare conductor of the item list (not a drum, a compound or a steel item): what gets these documents. */
export const isCableOrConductor = (name: string) => parseItem(name).type === "conductor" || /\b\d+(\.\d+)?\s*C(ORE)?\b.*\bSQ|\bCABLE\b/i.test(name);

export interface MastersResult { ran: boolean; drumGa?: number; csd?: number; dd?: number; gtpJobs?: AutoJob[]; failed?: { code: string; step: string; reason: string }[]; left?: number }

/** The GA drawing of every drum size in STD DRUM COST that has none yet; steel drums (code SD..., or "steel" in the size) drawn as steel. */
export async function fillDrumGaMaster(db: Db): Promise<number> {
  let made = 0;
  for (const m of await drumMasters(db)) {
    const steel = /^SD/i.test(m.code) || /steel/i.test(m.size);
    const fit: DrumFit = { ...m, layers: 0, turns: 0, capacityM: 0, holds: true };
    const key = drumKey(fit, steel);
    const r = await db.query(`INSERT INTO drum_ga_template (drum_key, drum_code, content, first_docket) VALUES ($1,$2,$3,$4) ON CONFLICT (drum_key) DO NOTHING RETURNING drum_key`,
      [key, m.code, drumGa(fit, steel), STANDARD_DOCKET]);
    made += r.rows.length;
  }
  return made;
}

/** One batch of the item documents master. The standard GTPs due come back as jobs, at most `gtpPerBatch`, for the route to run. */
export async function itemMastersBatch(db: Db, opts: { budgetMs?: number; gtpPerBatch?: number } = {}): Promise<MastersResult> {
  const claimed = (await db.query(
    `INSERT INTO sync_state (job, last_success_at, detail) VALUES ($1, now(), '{}'::jsonb)
     ON CONFLICT (job) DO UPDATE SET last_success_at = now() WHERE sync_state.last_success_at IS NULL OR sync_state.last_success_at < now() - interval '4 minutes 30 seconds'
     RETURNING job`, [JOB])).rows.length > 0;
  if (!claimed) return { ran: false };
  const t0 = Date.now(), budget = opts.budgetMs ?? 200_000, gtpMax = opts.gtpPerBatch ?? 6;
  const out: Required<Omit<MastersResult, "ran">> = { drumGa: 0, csd: 0, dd: 0, gtpJobs: [], failed: [], left: 0 };
  out.drumGa = await fillDrumGaMaster(db).catch((e) => { out.failed.push({ code: "drum master", step: "GA", reason: String(e).slice(0, 200) }); return 0; });

  const items = (await db.query(
    `SELECT r.code, r.name,
            EXISTS (SELECT 1 FROM drawing_library l WHERE l.kind = 'CSD' AND l.item_code = upper(r.code)) AS has_csd,
            EXISTS (SELECT 1 FROM drawing_library l WHERE l.kind = 'DD' AND l.item_code = upper(r.code) AND l.first_docket = $1) AS has_dd,
            EXISTS (SELECT 1 FROM sync_state s WHERE s.job = 'item-masters-dd:' || upper(r.code) AND s.detail->>'v' = '2') AS dd_tried,
            EXISTS (SELECT 1 FROM gtp_docket g JOIN gtp_auto_run x ON x."recordId" = g."id" WHERE g."docketNumber" = 'STD-' || upper(r.code)
                     AND ((x."status" = 'done' AND x."createdAt" >= $2::date) OR (x."status" = 'running' AND x."createdAt" > (now() AT TIME ZONE 'UTC') - interval '30 minutes')
                       OR (x."status" = 'failed' AND x."createdAt" > (now() AT TIME ZONE 'UTC') - interval '7 days'))) AS gtp_ok
       FROM ref_erp_item r WHERE r.active ORDER BY r.code`, [STANDARD_DOCKET, GTP_RULES])).rows as { code: string; name: string; has_csd: boolean; has_dd: boolean; dd_tried: boolean; gtp_ok: boolean }[];
  const todo = items.filter((r) => isCableOrConductor(r.name) && (!r.has_csd || (!r.has_dd && !r.dd_tried) || !r.gtp_ok));

  let i = 0, gtpWaiting = 0;
  for (; i < todo.length && Date.now() - t0 < budget; i++) {
    const it = todo[i], code = it.code.trim().toUpperCase();
    const line = { id: "", docket_no: STANDARD_DOCKET, propose_erp_item: `${it.name}@${code}` };
    const step = async (name: string, fn: () => Promise<unknown>) => {
      try { await fn(); } catch (e) { out.failed.push({ code, step: name, reason: e instanceof Error ? e.message.slice(0, 200) : String(e) }); }
    };
    // the CSD: Laser's uploaded standard where valid, else drawn by the app
    if (!it.has_csd && !standardCsd(code)) await step("CSD", async () => {
      const p = await csdPlan(db, line, {});
      const head = { docket: STANDARD_DOCKET };
      const draw = p.render(head, "dimensioned"), picture = p.render(head, "pictorial");
      await saveDrawing(db, { kind: "CSD", code, name: it.name, docket: STANDARD_DOCKET, keys: p.keys, withDims: draw.complete ? draw.svg : null, withoutDims: picture.svg });
      out.csd++;
    });
    // the drum drawing at the item's standard length; tried once per rule version (v2: lengths from the enquiry history, 25-Dec-26) (a missing length or OD is said on the master, not tried every batch)
    if (!it.has_dd && !it.dd_tried) await step("drum drawing", async () => {
      const p = await ddPlan(db, line);
      if ("error" in p) {
        await db.query(`INSERT INTO sync_state (job, last_success_at, detail) VALUES ($1, now(), $2::jsonb) ON CONFLICT (job) DO UPDATE SET last_success_at = now(), detail = $2::jsonb`,
          [`item-masters-dd:${code}`, JSON.stringify({ note: p.error, v: 2 })]);
        return;
      }
      const tpl = (await db.query(`SELECT content FROM drum_ga_template WHERE drum_key = $1`, [p.key])).rows[0]?.content as string | undefined;
      const content = drumSvg(p.fit, { docket: STANDARD_DOCKET, item: p.name, code, od: p.od, lengthM: p.lengthM, note: p.note, date: new Date().toISOString().slice(0, 10), steel: p.steel }, tpl ?? drumGa(p.fit, p.steel));
      await saveDrawing(db, { kind: "DD", code, name: it.name, docket: STANDARD_DOCKET, keys: p.keys, withDims: content, withoutDims: null });
      out.dd++;
    });
    // the standard GTP: no tender, so IS / Laser practice / ERP only
    if (!it.gtp_ok && out.gtpJobs.length >= gtpMax) gtpWaiting++;
    if (!it.gtp_ok && out.gtpJobs.length < gtpMax) await step("GTP", async () => {
      const no = stdRecord(code);
      let recordId: string | undefined = (await db.query(`SELECT "id" FROM gtp_docket WHERE "docketNumber" = $1 LIMIT 1`, [no])).rows[0]?.id;
      if (!recordId) recordId = (await db.query(
        `INSERT INTO gtp_docket ("id", "docketNumber", "utility", "partyName", "createdAt", "updatedAt") VALUES (gen_random_uuid()::text, $1, '', 'Standard (no tender)', now() AT TIME ZONE 'UTC', now() AT TIME ZONE 'UTC') RETURNING "id"`, [no])).rows[0].id;
      const f = parseItem(it.name);
      const started = await startAutoRun(db, AUTO_USER, recordId, {
        items: [{ ref: `item master ${code}`, partyItemName: it.name, erpName: it.name, erpCode: code, conductor: f.conductor ?? "", armouring: "", voltage: "", stdLength: "", qty: "", unit: "" }],
        onlyCodes: [code],
      });
      if (!started.ok) throw new Error(started.error);
      if (started.job) out.gtpJobs.push(started.job);
    });
  }
  // left: items not reached, and items reached whose GTP waits for a later batch
  out.left = todo.length - i + gtpWaiting;
  await db.query(`UPDATE sync_state SET detail = $2::jsonb WHERE job = $1`, [JOB, JSON.stringify({ drumGa: out.drumGa, csd: out.csd, dd: out.dd, gtp: out.gtpJobs.length, left: out.left, failed: out.failed.slice(0, 20), at: new Date().toISOString() })]);
  return { ran: true, ...out, failed: out.failed.slice(0, 30) };
}

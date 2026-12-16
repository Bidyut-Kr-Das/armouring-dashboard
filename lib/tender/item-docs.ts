// GTP, CSD and drum drawing (DD) per item line (Puja, 15-Dec-26).
// A document is made only when the line needs it (the line's own "required" column, else the docket's GTP / CSD / DD requirement),
// and only when someone clicks. A GTP click starts AUTO GTP for that one ERP item; the run's own status is the line's status.
// CSD: drawn in the app from the line's fields (lib/tender/csd.ts). Drum drawings have no generator yet: a click is recorded as NOT BUILT.
import type { Db } from './sql.ts';
import type { ErpItem } from '../gtp/auto/sources.ts';
import { splitNameCode, parseItem } from '../gtp/auto/parse-item.ts';
import { startAutoRun, type AutoJob, type GtpUser } from '../gtp/desk.ts';
import { conductorCsd, csdSpec, csdSvg, CSD_FIELDS, type CsdInputs } from './csd.ts';
import { conductorStrands } from './conductor.ts';
import { assessLayers, specValues } from './costing/spec-consumption.ts';
import { chooseDrum, drumGa, drumKey, drumMasters, drumSvg } from './drum-drawing.ts';

import { COLS, isRequired, isRequiredKind, type DocKind } from './item-docs-rules.ts';
export { DOC_KINDS, isRequired, isRequiredKind, requiredSql, type DocKind } from './item-docs-rules.ts';

export type Fail = { ok: false; status: number; error: string };
export type ItemDocResult = { ok: true; kind: DocKind; status: 'GENERATING' | 'GENERATED' | 'NOT BUILT' | 'FAILED'; note: string; job: AutoJob | null; documentId: string };

/** One click on a line: checks the need, then starts the GTP for that item (or records that the CSD / DD generator is not built). */
export async function requestItemDocument(db: Db, user: GtpUser, itemId: unknown, kind: unknown, inputs?: unknown): Promise<ItemDocResult | Fail> {
  if (!user?.email) return { ok: false, status: 401, error: 'Sign in first' };
  if (kind !== 'GTP' && kind !== 'CSD' && kind !== 'DD') return { ok: false, status: 400, error: 'Unknown document kind' };
  if (itemId == null || !/^\d+$/.test(String(itemId))) return { ok: false, status: 400, error: 'Missing item line' };
  const c = COLS[kind];
  const line = (await db.query(
    `SELECT i.id::text, i.docket_no, i.propose_erp_item, i.party_item_name, i.conductor, i.armouring, i.voltage_grade, i.std_length::text AS std_length,
            i.qty::text AS qty, i.unit, i.${c.line} AS line_req, e.${c.docket} AS docket_req, i.gtp_required AS gtp_line, e.gtp_requirement AS gtp_docket, e.master, e.utility, e.party_name
       FROM enquiry_item i JOIN enquiry e ON e.docket_no = i.docket_no
      WHERE i.id::text = $1 AND i.deleted_at IS NULL AND e.deleted_at IS NULL`, [String(itemId)])).rows[0];
  if (!line) return { ok: false, status: 404, error: 'Item line not found' };
  if (!isRequiredKind(kind, { line: line.line_req, docket: line.docket_req }, { line: line.gtp_line, docket: line.gtp_docket }))
    return { ok: false, status: 409, error: `${c.label} is not required for this line. Set "${c.label} required" on the line (or the docket) first.` };

  const record = (status: string, note: string, gtp?: { recordId: string; runId: string }) => db.query(
    `INSERT INTO item_document (item_id, docket_no, kind, status, gtp_record_id, gtp_run_id, note, requested_by) VALUES ($1::bigint,$2,$3,$4,$5,$6,$7,$8) RETURNING id::text`,
    [line.id, line.docket_no, kind, status, gtp?.recordId ?? null, gtp?.runId ?? null, note, user.email]).then(r => String(r.rows[0].id));

  if (kind === 'CSD') {
    // typed fields: only the known ones, short text; kept so the next click starts from them
    const typed: CsdInputs = {};
    for (const [k] of CSD_FIELDS) { const v = (inputs as Record<string, unknown> | undefined)?.[k]; if (typeof v === 'string' && v.trim()) typed[k] = v.trim().slice(0, 80); }
    const { name, code } = splitNameCode(String(line.propose_erp_item ?? line.party_item_name ?? ''));
    const head = { docket: line.docket_no, item: name, code, party: line.party_name ?? undefined, date: new Date().toISOString().slice(0, 10) };
    // a bare conductor (ACSR / AAAC / AAC) is drawn wire by wire: stranding from the spec / GTP, the ERP name or IS 398 (16-Dec-26)
    const strands = conductorStrands(name, (await specValues(db, line.docket_no, code, line.id)).get('stranding')?.value);
    const spec = csdSpec(name, typed);
    const draw = strands ? conductorCsd(strands, head, "dimensioned") : csdSvg(spec, head, "dimensioned");
    const picture = strands ? conductorCsd(strands, head, "pictorial") : csdSvg(spec, head, "pictorial");
    const note = draw.complete ? 'CSD drawn: check the values and their sources' : `CSD drawn, incomplete: fill ${draw.missing.join(', ')}`;
    const id = (await db.query(
      `INSERT INTO item_document (item_id, docket_no, kind, status, note, requested_by, inputs, content, file_name) VALUES ($1::bigint,$2,'CSD','GENERATED',$3,$4,$5::jsonb,$6,$7) RETURNING id::text`,
      [line.id, line.docket_no, note, user.email, JSON.stringify(typed), JSON.stringify({ dimensioned: draw.svg, pictorial: picture.svg }), `CSD - ${line.docket_no} - ${name}`.slice(0, 200)])).rows[0].id;
    return { ok: true, kind, status: 'GENERATED', note, job: null, documentId: String(id) };
  }
  if (kind === 'DD') {
    // Drum drawing (16-Dec-26): the cable's OD from the spec (IS tables where the spec is silent), the length per drum, the drum
    // fixed by the tender or the standard / smallest drum that holds it (DRUM_CAPACITY_STANDARD).
    const { name, code } = splitNameCode(String(line.propose_erp_item ?? line.party_item_name ?? ''));
    const sv = await specValues(db, line.docket_no, code, line.id);
    // a bare conductor's OD from its stranding (IS 398 where the name has none); a cable's from its layers (16-Dec-26)
    const strands = conductorStrands(name, sv.get('stranding')?.value);
    const a = strands ? { od: strands.od, missing: [] as string[] } : assessLayers(name, sv);
    const std = (await db.query(`SELECT data->>'DRUM CODE' AS drum, data->>'STD LENGTH' AS len FROM sheet_snapshot WHERE sheet_key = 'CIRCULARS' AND tab_name = 'STD DRUM MAP' AND upper(btrim(data->>'ITEM CODE')) = upper($1) LIMIT 1`, [code])).rows[0];
    // length per drum: the line, the item's STD DRUM MAP row, else the spec / GTP drum length (km taken as such when under 10)
    const specLen = Number(String(sv.get('drum_length')?.value ?? '').match(/\d+(?:\.\d+)?/)?.[0] ?? 0);
    const lengthM = Number(String(line.std_length ?? '').replace(/[^\d.]/g, '')) || Number(String(std?.len ?? '').replace(/[^\d.]/g, '')) || (specLen && specLen < 10 ? specLen * 1000 : specLen) || 0;
    const fixed = sv.get('drum')?.source.includes('TENDER') ? sv.get('drum')!.value : undefined;
    let status = 'GENERATED', note: string, content: string | null = null;
    if (!a.od) { status = 'FAILED'; note = `drum drawing not made: ${strands === null && parseItem(name).type === 'conductor' ? 'conductor stranding not in the spec, the ERP name or the IS 398 table' : `cable OD unknown - ${a.missing.join(', ')}`}`; }
    else if (!lengthM) { status = 'FAILED'; note = 'drum drawing not made: no length per drum (line standard length or STD DRUM MAP)'; }
    else {
      const pick = chooseDrum(await drumMasters(db), a.od, lengthM, { fixed, standard: std?.drum ? String(std.drum).trim() : undefined });
      if (!pick.fit) { status = 'FAILED'; note = `drum drawing not made: ${pick.note}`; }
      else {
        const steel = /steel/i.test(`${fixed ?? ''} ${pick.fit.code} ${pick.fit.size}`) || /^SD/i.test(pick.fit.code);
        // the drum size's GA, made once and reused (Puja, 16-Dec-26)
        const key = drumKey(pick.fit, steel);
        let tpl: string | undefined = (await db.query(`SELECT content FROM drum_ga_template WHERE drum_key = $1`, [key])).rows[0]?.content;
        if (!tpl) {
          tpl = drumGa(pick.fit, steel);
          await db.query(`INSERT INTO drum_ga_template (drum_key, drum_code, content, first_docket) VALUES ($1,$2,$3,$4) ON CONFLICT (drum_key) DO NOTHING`, [key, pick.fit.code, tpl, line.docket_no]);
        }
        note = `drum drawing: ${pick.note}`;
        content = drumSvg(pick.fit, { docket: line.docket_no, item: name, code, od: a.od, lengthM, note: pick.note, date: new Date().toISOString().slice(0, 10), steel }, tpl);
      }
    }
    const id = (await db.query(
      `INSERT INTO item_document (item_id, docket_no, kind, status, note, requested_by, content, file_name) VALUES ($1::bigint,$2,'DD',$3,$4,$5,$6,$7) RETURNING id::text`,
      [line.id, line.docket_no, status, note, user.email, content, `Drum drawing - ${line.docket_no} - ${name}`.slice(0, 200)])).rows[0].id;
    return { ok: true, kind, status: status as 'GENERATED', note, job: null, documentId: String(id) };
  }
  if (kind !== 'GTP') {
    const note = `${c.label} generator is not built in the app yet: request recorded`;
    return { ok: true, kind, status: 'NOT BUILT', note, job: null, documentId: await record('NOT BUILT', note) };
  }

  const { code } = splitNameCode(String(line.propose_erp_item ?? ''));
  if (!code) return { ok: false, status: 409, error: 'No ERP item proposed on this line yet: the GTP needs the ERP item' };

  // the GTP tool's record of the docket; an app docket gets one on its first GTP
  let recordId: string | undefined = (await db.query(`SELECT "id" FROM gtp_docket WHERE "docketNumber" = $1 ORDER BY "createdAt" LIMIT 1`, [line.docket_no])).rows[0]?.id;
  if (!recordId) recordId = (await db.query(
    `INSERT INTO gtp_docket ("id", "docketNumber", "utility", "partyName", "createdAt", "updatedAt") VALUES (gen_random_uuid()::text, $1, $2, $3, now() AT TIME ZONE 'UTC', now() AT TIME ZONE 'UTC') RETURNING "id"`,
    [line.docket_no, line.utility ?? null, line.party_name ?? null])).rows[0].id;

  // App dockets are not in a Smartsheet item list: their lines go to the run from here.
  const items: ErpItem[] | undefined = line.master === 'dashboard' ? (await db.query(
    `SELECT id::text, propose_erp_item, party_item_name, conductor, armouring, voltage_grade, std_length::text AS std_length, qty::text AS qty, unit, duplicate_item
       FROM enquiry_item WHERE docket_no = $1 AND deleted_at IS NULL ORDER BY id`, [line.docket_no])).rows.map(r => {
    const s = splitNameCode(String(r.propose_erp_item ?? ''));
    const dup = r.duplicate_item && !/^(false|no|0)$/i.test(String(r.duplicate_item));
    return { ref: `app line ${r.id}`, partyItemName: r.party_item_name ?? '', erpName: s.name, erpCode: s.code, conductor: r.conductor ?? '', armouring: r.armouring ?? '',
      voltage: r.voltage_grade ?? '', stdLength: r.std_length ?? '', qty: r.qty ?? '', unit: r.unit ?? '',
      ...(dup ? { skipped: 'Marked DUPLICATE ITEM' } : !s.name ? { skipped: 'No ERP item proposed' } : {}) };
  }) : undefined;

  const started = await startAutoRun(db, user, recordId, { items, onlyCodes: [code] });
  if (!started.ok) return started;
  if (!started.job) return { ok: false, status: 409, error: 'An AUTO GTP run of this docket is already running: wait for it to finish, then click again' };
  const note = `AUTO GTP started for ${code}`;
  const documentId = await record('GENERATING', note, { recordId: started.job.recordId, runId: started.run.id });
  return { ok: true, kind, status: 'GENERATING', note, job: started.job, documentId };
}

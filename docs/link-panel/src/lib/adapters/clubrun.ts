import type { PlanRow } from '../types';

/**
 * Club & Run adapter. The real field names of Club & Run were NOT inspected (the app did not answer
 * when this was written), so the mapping is configuration, not code.
 *
 * CLUBRUN_PLAN_URL   JSON endpoint (or export) that returns the production-plan rows
 * CLUBRUN_FIELD_MAP  JSON: our field name -> Club & Run field name, for example
 *   {"planRef":"id","contractNo":"contract_no","itemCode":"item_code","customer":"party",
 *    "plannedQty":"qty","producedQty":"produced","status":"status","plannedDate":"plan_date","actualDate":"done_date"}
 * CLUBRUN_ROWS_PATH  optional, where the array sits in the JSON, e.g. "data.rows" (default: the root array or `data`)
 */
export type FieldMap = Partial<Record<keyof PlanRow, string>>;

const num = (v: unknown): number | undefined => {
  if (v === null || v === undefined || v === '') return undefined;
  const n = Number(String(v).replace(/,/g, ''));
  return Number.isFinite(n) ? n : undefined;
};
const str = (v: unknown): string | undefined => (v === null || v === undefined || v === '' ? undefined : String(v).trim());
const iso = (v: unknown): string | undefined => {
  const s = str(v);
  if (!s) return undefined;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString().slice(0, 10);
};

export function mapPlans(raw: Record<string, unknown>[], map: FieldMap): PlanRow[] {
  if (!map.planRef) throw new Error('CLUBRUN_FIELD_MAP must map planRef');
  const get = (r: Record<string, unknown>, k: keyof PlanRow) => (map[k] ? r[map[k] as string] : undefined);
  return raw
    .map((r) => ({
      planRef: str(get(r, 'planRef')) ?? '',
      contractNo: str(get(r, 'contractNo')),
      itemCode: str(get(r, 'itemCode')),
      poNo: str(get(r, 'poNo')),
      quotationNo: str(get(r, 'quotationNo')),
      docketNo: str(get(r, 'docketNo')),
      customer: str(get(r, 'customer')),
      plannedQty: num(get(r, 'plannedQty')),
      producedQty: num(get(r, 'producedQty')),
      status: str(get(r, 'status')),
      plannedDate: iso(get(r, 'plannedDate')),
      actualDate: iso(get(r, 'actualDate')),
    }))
    .filter((p) => p.planRef !== '');
}

export function pickRows(json: unknown, path?: string): Record<string, unknown>[] {
  let cur: unknown = json;
  if (path) for (const k of path.split('.')) cur = (cur as Record<string, unknown> | undefined)?.[k];
  else if (!Array.isArray(cur) && cur && typeof cur === 'object') cur = (cur as Record<string, unknown>).data;
  if (!Array.isArray(cur)) throw new Error('Club & Run response has no row array; set CLUBRUN_ROWS_PATH');
  return cur as Record<string, unknown>[];
}

export async function loadPlans(env = process.env): Promise<PlanRow[]> {
  const url = env.CLUBRUN_PLAN_URL;
  const mapJson = env.CLUBRUN_FIELD_MAP;
  if (!url || !mapJson) throw new Error('Set CLUBRUN_PLAN_URL and CLUBRUN_FIELD_MAP (see adapters/clubrun.ts)');
  const res = await fetch(url, { headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error(`Club & Run answered ${res.status}`);
  return mapPlans(pickRows(await res.json(), env.CLUBRUN_ROWS_PATH), JSON.parse(mapJson) as FieldMap);
}

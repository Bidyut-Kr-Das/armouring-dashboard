import type { Dispatch, TenderOrder } from '../types';
import { normKey } from '../normalize';

export type Db = { query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<{ rows: T[] }> };

/**
 * Won orders come from the ERP contract dump (CONT DUMP, synced from the TENDER DUMP sheet) joined to the
 * quotation dump to get the docket no. See sql/001_app_link.sql (view v_won_orders).
 */
export async function loadOrders(db: Db): Promise<TenderOrder[]> {
  const { rows } = await db.query<{
    contract_vr_no: string; item_code: string | null; po_no: string | null; quotation_no: string | null;
    docket_no: string | null; utility: string | null; customer: string | null; ordered_qty: string | number | null;
    schedule_end: string | Date | null;
  }>('select * from v_won_orders');
  return rows.map((r) => ({
    contractVrNo: r.contract_vr_no,
    itemCode: r.item_code ?? undefined,
    poNo: r.po_no ?? undefined,
    quotationNo: r.quotation_no ?? undefined,
    docketNo: r.docket_no ?? undefined,
    utility: r.utility ?? undefined,
    customer: r.customer ?? undefined,
    orderedQty: r.ordered_qty === null ? undefined : Number(r.ordered_qty),
    scheduleEnd: r.schedule_end ? new Date(r.schedule_end).toISOString().slice(0, 10) : undefined,
  }));
}

/** Dispatched quantity per contract + item, summed from the Supply history API (verified fields). */
export function aggregateDispatches(rows: { contractVrNo?: string; itemCode?: string; invoiceQty?: number | string; saleBillDate?: string }[]): Dispatch[] {
  const m = new Map<string, Dispatch>();
  for (const r of rows) {
    if (!r.contractVrNo) continue;
    const key = `${normKey(r.contractVrNo)}|${normKey(r.itemCode)}`;
    const q = Number(r.invoiceQty ?? 0) || 0;
    const cur = m.get(key) ?? { contractVrNo: r.contractVrNo, itemCode: r.itemCode, dispatchedQty: 0 };
    cur.dispatchedQty += q;
    if (r.saleBillDate && (!cur.lastBillDate || r.saleBillDate > cur.lastBillDate)) cur.lastBillDate = r.saleBillDate;
    m.set(key, cur);
  }
  return [...m.values()];
}

export async function loadDispatches(baseUrl = process.env.TENDERS_BASE_URL ?? ''): Promise<Dispatch[]> {
  const res = await fetch(`${baseUrl}/api/supply-history`, { headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error(`Supply history answered ${res.status}`);
  const json = (await res.json()) as { data?: Parameters<typeof aggregateDispatches>[0] };
  return aggregateDispatches(json.data ?? []);
}

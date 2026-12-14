import { findOrders, matchOrders, statusFor } from '@/lib/engine';
import { getSources, getStore, getUser } from '@/lib/wiring';

/**
 * Read-only. GET /api/link/context?q=<docket | contract | PO | quotation no>
 * Used by the docket drawer, the PV / LD screens and the Club & Run chatbot tools (chatbot/tools.json).
 * `q=late` returns the late-order list.
 */
export async function GET(req: Request) {
  const user = await getUser(req);
  if (!user) return Response.json({ error: 'sign in first' }, { status: 401 });
  const q = new URL(req.url).searchParams.get('q')?.trim() ?? '';
  if (!q) return Response.json({ error: 'q is required' }, { status: 400 });

  const src = await getSources();
  const [orders, plans, dispatches, confirmed] = await Promise.all([src.orders(), src.plans(), src.dispatches(), (await getStore()).confirmedLinks()]);
  const { links } = matchOrders(orders, plans, confirmed);

  if (q.toLowerCase() === 'late') {
    const late = orders.map((o) => statusFor(o, links, plans, dispatches)).filter((s) => s.lateDays > 0).sort((a, b) => b.lateDays - a.lateDays).slice(0, 50);
    return Response.json({ late });
  }
  const found = findOrders(orders, q).slice(0, 20);
  return Response.json({ orders: found.map((o) => statusFor(o, links, plans, dispatches)) });
}

import { loadPlans } from './adapters/clubrun';
import { loadDispatches, loadOrders, type Db } from './adapters/tenders';
import { PgStore } from './pg-store';
import type { LinkStore, Sources } from './store';
import type { Role, User } from './types';

/**
 * The only place that touches the host app. Asmita adapts these three functions to the real app:
 *  - getDb():   the app's Postgres pool (`pg`), read access to erp_cont / erp_qtn, write to app_link / link_event
 *  - getUser(): the signed-in user from the app's session (the Tenders app has /api/auth/session)
 */
let dbPromise: Promise<Db> | undefined;
export function getDb(): Promise<Db> {
  dbPromise ??= (async () => {
    const { Pool } = await import('pg'); // add "pg" to the app if it is not there
    return new Pool({ connectionString: process.env.DATABASE_URL }) as unknown as Db;
  })();
  return dbPromise;
}

export async function getStore(): Promise<LinkStore> {
  return new PgStore(await getDb());
}

export async function getSources(): Promise<Sources> {
  const db = await getDb();
  return { orders: () => loadOrders(db), plans: () => loadPlans(), dispatches: () => loadDispatches() };
}

/** Replace with the app's real session lookup. Default is read-only: no session means no access. */
export async function getUser(req: Request): Promise<User | null> {
  const base = process.env.TENDERS_BASE_URL ?? new URL(req.url).origin;
  const res = await fetch(`${base}/api/auth/session`, { headers: { cookie: req.headers.get('cookie') ?? '' } });
  const s = (await res.json()) as { user?: { email?: string; role?: string } } | null;
  if (!s?.user?.email) return null;
  const role: Role = s.user.role === 'admin' ? 'admin' : s.user.role === 'planner' ? 'planner' : 'viewer';
  return { id: s.user.email, role };
}

import type { Db } from './adapters/tenders';
import type { LinkStore, LogEvent } from './store';
import type { Link } from './types';

/** Postgres store for confirmed links and the command log (tables in sql/001_app_link.sql). */
export class PgStore implements LinkStore {
  constructor(private db: Db) {}

  async confirmedLinks(): Promise<Link[]> {
    const { rows } = await this.db.query<{ plan_ref: string; order_key: string; method: Link['method']; confidence: Link['confidence']; note: string | null }>(
      `select plan_ref, order_key, method, confidence, note from app_link where confidence = 'confirmed'`,
    );
    return rows.map((r) => ({ planRef: r.plan_ref, orderKey: r.order_key, method: r.method, confidence: r.confidence, note: r.note ?? undefined }));
  }

  async saveLink(l: Link, by: string): Promise<void> {
    await this.db.query(
      `insert into app_link (plan_ref, order_key, method, confidence, note, created_by)
       values ($1,$2,$3,$4,$5,$6)
       on conflict (plan_ref) do update
         set order_key = excluded.order_key, method = excluded.method, confidence = excluded.confidence,
             note = excluded.note, created_by = excluded.created_by, created_at = now()`,
      [l.planRef, l.orderKey, l.method, l.confidence, l.note ?? null, by],
    );
  }

  async removeLink(planRef: string): Promise<void> {
    await this.db.query(`delete from app_link where plan_ref = $1`, [planRef]);
  }

  async logEvent(e: LogEvent): Promise<void> {
    await this.db.query(`insert into link_event (at, user_id, cmd, result) values ($1,$2,$3,$4)`, [e.at, e.user, e.cmd, e.result]);
  }

  async recentEvents(n: number): Promise<LogEvent[]> {
    const { rows } = await this.db.query<{ at: string | Date; user_id: string; cmd: string; result: string }>(
      `select at, user_id, cmd, result from link_event order by at desc limit $1`,
      [n],
    );
    return rows.reverse().map((r) => ({ at: new Date(r.at).toISOString(), user: r.user_id, cmd: r.cmd, result: r.result }));
  }
}

import type { Dispatch, Link, PlanRow, TenderOrder } from './types';

export type LogEvent = { at: string; user: string; cmd: string; result: string };

/** Where confirmed / manual links and the command log are kept. */
export interface LinkStore {
  confirmedLinks(): Promise<Link[]>;
  saveLink(link: Link, by: string): Promise<void>;
  removeLink(planRef: string, by: string): Promise<void>;
  logEvent(e: LogEvent): Promise<void>;
  recentEvents(n: number): Promise<LogEvent[]>;
}

/** Where the data to be linked is read from (read-only). */
export interface Sources {
  orders(): Promise<TenderOrder[]>;
  plans(): Promise<PlanRow[]>;
  dispatches(): Promise<Dispatch[]>;
}

/** In-memory store, used by tests and for a first dry run without a database. */
export class MemoryStore implements LinkStore {
  links: Link[] = [];
  events: LogEvent[] = [];
  async confirmedLinks() {
    return [...this.links];
  }
  async saveLink(link: Link) {
    this.links = this.links.filter((l) => l.planRef !== link.planRef);
    this.links.push(link);
  }
  async removeLink(planRef: string) {
    this.links = this.links.filter((l) => l.planRef !== planRef);
  }
  async logEvent(e: LogEvent) {
    this.events.push(e);
  }
  async recentEvents(n: number) {
    return this.events.slice(-n);
  }
}

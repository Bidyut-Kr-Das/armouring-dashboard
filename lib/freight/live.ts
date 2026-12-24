// Live update of the freight auction over WebSocket (user, 24-Dec-26): Vercel Functions keep WebSocket connections
// (vercel.com/docs/functions/websockets), but each connection sits on its own instance, so a change made on one instance
// reaches the others through Postgres: every change to a load, its auction or its bids takes lockLoad (core.ts), which
// sends NOTIFY freight_live in the same transaction (sent only when it commits). Each instance keeps ONE listening
// connection while it has sockets open, and tells each socket only "changed": the page then reads its own data again
// through the APIs it already uses, so who may see what stays as it is.
import { Client, neonConfig } from "@neondatabase/serverless";
import ws from "ws";

export const CHANNEL = "freight_live";
type Sub = () => void;

const subs = new Set<Sub>();
let client: Client | null = null, starting: Promise<void> | null = null, idle: ReturnType<typeof setTimeout> | undefined, wait: ReturnType<typeof setTimeout> | undefined;

/** LISTEN needs a session of its own: Neon's direct host, not the pooler (which shares sessions between callers). */
function directUrl() {
  const url = process.env.DATABASE_URL ?? "";
  return url.replace(/-pooler\./, ".");
}
/** A local Postgres (dev) has no Neon websocket; there the pages keep polling. */
export const liveOn = () => !!process.env.DATABASE_URL && !/@(localhost|127\.0\.0\.1)[:/]/.test(process.env.DATABASE_URL);

/** Many changes close together (an auction start invites many) reach a socket as one. */
function fanOut() {
  if (wait) return;
  wait = setTimeout(() => {
    wait = undefined;
    for (const s of subs) try { s(); } catch { /* a closed socket */ }
  }, 150);
}

async function start() {
  neonConfig.webSocketConstructor = ws;
  const c = new Client(directUrl());
  const drop = (e?: unknown) => {
    if (e) console.error("[freight live]", e instanceof Error ? e.message : e);
    if (client === c) client = null;
    c.end().catch(() => {});
    if (subs.size) setTimeout(() => void ensure(), 2000); // listen again; the pages poll meanwhile
  };
  c.on("notification", fanOut);
  c.on("error", drop);
  await c.connect();
  await c.query(`LISTEN ${CHANNEL}`);
  client = c;
  fanOut(); // anything changed while not listening
}
function ensure() {
  if (client || starting || !subs.size) return starting ?? Promise.resolve();
  starting = start().catch((e) => { console.error("[freight live]", e instanceof Error ? e.message : e); setTimeout(() => void ensure(), 5000); }).finally(() => { starting = null; });
  return starting;
}

/** Calls `fn` on every change; the returned function stops it. The listening connection closes a minute after the last socket. */
export function subscribe(fn: Sub) {
  subs.add(fn);
  clearTimeout(idle);
  void ensure();
  return () => {
    subs.delete(fn);
    if (subs.size) return;
    clearTimeout(idle);
    idle = setTimeout(() => { if (!subs.size && client) { client.end().catch(() => {}); client = null; } }, 60_000);
  };
}

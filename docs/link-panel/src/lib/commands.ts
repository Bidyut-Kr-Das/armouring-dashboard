import { findOrders, matchOrders, statusFor } from './engine';
import { eqKey, orderKeyOf } from './normalize';
import type { LinkStore, Sources } from './store';
import type { Link, OrderStatus, User } from './types';

/**
 * The terminal panel is NOT a shell. Every command below is a fixed, allow-listed function.
 * Nothing the user types is ever passed to a shell, a SQL string or a file path.
 * Read commands are open to any signed-in user; link / unlink / accept need role planner or admin
 * and always ask for a confirm step first.
 */
export type CommandResult = { lines: string[]; confirm?: { token: string; prompt: string } };

type Deps = { user: User; store: LinkStore; sources: Sources; now?: () => Date };

type Pending = { user: string; run: () => Promise<string[]>; expires: number; cmd: string };
const pending = new Map<string, Pending>();
let counter = 0;

const HELP = [
  'Commands (read-only unless marked *):',
  '  status                     counts of orders, plans, links, gaps',
  '  show <id>                  one order: docket / contract / PO / quotation no',
  '  late                       orders past contract schedule and not fully dispatched',
  '  unlinked orders|plans      orders with no plan / plans with no order',
  '  candidates                 possible matches that need a person to confirm',
  '  links                      linked orders (first 20)',
  '  log [n]                    last n commands (default 10)',
  '* link <contract[:item]> <planRef>   link by hand (asks to confirm)',
  '* accept <planRef>                   confirm a candidate (asks to confirm)',
  '* unlink <planRef>                   remove a link (asks to confirm)',
  '  confirm <token>            run the pending * command',
  '  help | clear',
];

const pad = (s: unknown, n: number) => String(s ?? '').padEnd(n).slice(0, n);

function fmtStatus(s: OrderStatus): string[] {
  const out = [
    `${s.docketNo ?? '-'}  ${s.contractVrNo}  ${s.itemCode ?? '-'}  ${s.customer ?? ''}`,
    `  state ${s.state.toUpperCase()}  ordered ${s.orderedQty ?? '-'}  planned ${s.plannedQty}  produced ${s.producedQty}  dispatched ${s.dispatchedQty}`,
    `  schedule end ${s.scheduleEnd ?? '-'}${s.lateDays ? `  LATE ${s.lateDays} d` : ''}`,
  ];
  for (const p of s.plans) {
    out.push(`  plan ${p.planRef}: ${p.status ?? '-'}  qty ${p.plannedQty ?? '-'}  planned ${p.plannedDate ?? '-'}  actual ${p.actualDate ?? '-'}`);
  }
  for (const f of s.flags) out.push(`  ! ${f}`);
  return out;
}

async function load(d: Deps) {
  const [orders, plans, dispatches, confirmed] = await Promise.all([
    d.sources.orders(),
    d.sources.plans(),
    d.sources.dispatches(),
    d.store.confirmedLinks(),
  ]);
  const match = matchOrders(orders, plans, confirmed);
  return { orders, plans, dispatches, confirmed, match };
}

const canWrite = (u: User) => u.role === 'planner' || u.role === 'admin';

function ask(d: Deps, cmd: string, prompt: string, run: () => Promise<string[]>): CommandResult {
  const token = `c${++counter}${Math.floor(Math.random() * 9000 + 1000)}`;
  pending.set(token, { user: d.user.id, run, expires: Date.now() + 120_000, cmd });
  return { lines: [prompt, `type: confirm ${token}   (valid 2 minutes)`], confirm: { token, prompt } };
}

export async function handleCommand(rawLine: string, d: Deps): Promise<CommandResult> {
  const line = rawLine.trim().slice(0, 200);
  const [cmd = '', ...args] = line.split(/\s+/);
  const now = (d.now ?? (() => new Date()))();
  let result: CommandResult;

  try {
    result = await run(cmd.toLowerCase(), args, d, now);
  } catch (e) {
    result = { lines: [`error: ${(e as Error).message}`] };
  }
  if (cmd) {
    await d.store.logEvent({
      at: now.toISOString(),
      user: d.user.id,
      cmd: line,
      result: result.lines[0] ?? '',
    });
  }
  return result;
}

async function run(cmd: string, args: string[], d: Deps, now: Date): Promise<CommandResult> {
  switch (cmd) {
    case '':
      return { lines: [] };
    case 'help':
      return { lines: HELP };

    case 'status': {
      const { orders, plans, dispatches, confirmed, match } = await load(d);
      const late = orders
        .map((o) => statusFor(o, match.links, plans, dispatches, now))
        .filter((s) => s.lateDays > 0).length;
      return {
        lines: [
          `orders ${orders.length}   plan rows ${plans.length}`,
          `linked ${match.links.length} (confirmed by person ${confirmed.length})   candidates ${match.candidates.length}`,
          `orders with no plan ${match.unmatchedOrders.length}   plans with no order ${match.unmatchedPlans.length}`,
          `past schedule and not dispatched ${late}`,
        ],
      };
    }

    case 'show': {
      const q = args[0];
      if (!q) return { lines: ['usage: show <docket | contract | PO | quotation no>'] };
      const { orders, plans, dispatches, match } = await load(d);
      const found = findOrders(orders, q);
      if (!found.length) return { lines: [`no order found for ${q}`] };
      return { lines: found.slice(0, 10).flatMap((o) => fmtStatus(statusFor(o, match.links, plans, dispatches, now))) };
    }

    case 'late': {
      const { orders, plans, dispatches, match } = await load(d);
      const rows = orders
        .map((o) => statusFor(o, match.links, plans, dispatches, now))
        .filter((s) => s.lateDays > 0)
        .sort((a, b) => b.lateDays - a.lateDays)
        .slice(0, 25);
      if (!rows.length) return { lines: ['no late orders'] };
      return {
        lines: [
          `${pad('DOCKET', 18)}${pad('CONTRACT', 14)}${pad('LATE d', 8)}${pad('STATE', 14)}CUSTOMER`,
          ...rows.map((s) => `${pad(s.docketNo ?? '-', 18)}${pad(s.contractVrNo, 14)}${pad(s.lateDays, 8)}${pad(s.state, 14)}${s.customer ?? ''}`),
        ],
      };
    }

    case 'unlinked': {
      const { match } = await load(d);
      if (args[0] === 'plans') {
        return { lines: match.unmatchedPlans.slice(0, 30).map((p) => `${pad(p.planRef, 14)}${pad(p.contractNo ?? '-', 14)}${pad(p.itemCode ?? '-', 12)}${p.customer ?? ''}`) };
      }
      if (args[0] === 'orders') {
        return { lines: match.unmatchedOrders.slice(0, 30).map((o) => `${pad(o.docketNo ?? '-', 18)}${pad(o.contractVrNo, 14)}${pad(o.itemCode ?? '-', 12)}${o.customer ?? o.utility ?? ''}`) };
      }
      return { lines: ['usage: unlinked orders | unlinked plans'] };
    }

    case 'candidates': {
      const { match } = await load(d);
      if (!match.candidates.length) return { lines: ['no candidates'] };
      return { lines: match.candidates.slice(0, 30).map((c) => `${pad(c.planRef, 14)}-> ${pad(c.orderKey, 28)}${c.note ?? ''}`) };
    }

    case 'links': {
      const { match } = await load(d);
      return {
        lines: [`${match.links.length} links`, ...match.links.slice(0, 20).map((l) => `${pad(l.planRef, 14)}-> ${pad(l.orderKey, 28)}${l.method}/${l.confidence}`)],
      };
    }

    case 'log': {
      const n = Math.min(Math.max(parseInt(args[0] ?? '10', 10) || 10, 1), 50);
      const ev = await d.store.recentEvents(n);
      return { lines: ev.length ? ev.map((e) => `${e.at.slice(0, 19)}  ${pad(e.user, 10)}${e.cmd}  ->  ${e.result}`) : ['log is empty'] };
    }

    case 'link':
    case 'accept':
    case 'unlink': {
      if (!canWrite(d.user)) return { lines: [`${cmd}: your role (${d.user.role}) is read-only`] };
      const { orders, plans, match } = await load(d);

      if (cmd === 'unlink') {
        const planRef = args[0];
        if (!planRef) return { lines: ['usage: unlink <planRef>'] };
        const existing = match.links.find((l) => eqKey(l.planRef, planRef));
        if (!existing) return { lines: [`plan ${planRef} has no link`] };
        if (existing.confidence !== 'confirmed' && existing.method !== 'manual') {
          return { lines: [`plan ${planRef} is linked automatically by ${existing.method}. Fix the key in the source, or confirm a different link with: link <contract> ${planRef}`] };
        }
        return ask(d, line(cmd, args), `remove link ${existing.planRef} -> ${existing.orderKey}?`, async () => {
          await d.store.removeLink(existing.planRef, d.user.id);
          return [`removed ${existing.planRef} -> ${existing.orderKey}`];
        });
      }

      if (cmd === 'accept') {
        const planRef = args[0];
        const c = match.candidates.find((x) => eqKey(x.planRef, planRef ?? ''));
        if (!c) return { lines: [`no candidate for ${planRef ?? '(missing planRef)'}`] };
        return ask(d, line(cmd, args), `confirm ${c.planRef} -> ${c.orderKey}  (${c.note})?`, async () => {
          await d.store.saveLink({ ...c, method: 'manual', confidence: 'confirmed' }, d.user.id);
          return [`linked ${c.planRef} -> ${c.orderKey}`];
        });
      }

      // link <contract[:item]> <planRef>
      const [target, planRef] = args;
      if (!target || !planRef) return { lines: ['usage: link <contract[:item]> <planRef>'] };
      const [contract, item] = target.split(':');
      const plan = plans.find((p) => eqKey(p.planRef, planRef));
      if (!plan) return { lines: [`plan ${planRef} not found in Club & Run`] };
      const cands = orders.filter((o) => eqKey(o.contractVrNo, contract) && (!item || eqKey(o.itemCode, item)));
      if (!cands.length) return { lines: [`contract ${contract} not found in Tenders orders`] };
      if (cands.length > 1) {
        return { lines: [`contract ${contract} has ${cands.length} item lines; add the item: ${cands.slice(0, 6).map((o) => `${o.contractVrNo}:${o.itemCode}`).join('  ')}`] };
      }
      const o = cands[0]!;
      const link: Link = { orderKey: orderKeyOf(o), planRef: plan.planRef, method: 'manual', confidence: 'confirmed' };
      return ask(d, line(cmd, args), `link plan ${plan.planRef} (${plan.customer ?? '-'}) to ${link.orderKey} (${o.customer ?? o.utility ?? '-'})?`, async () => {
        await d.store.saveLink(link, d.user.id);
        return [`linked ${plan.planRef} -> ${link.orderKey}`];
      });
    }

    case 'confirm': {
      const token = args[0] ?? '';
      const p = pending.get(token);
      if (!p || p.user !== d.user.id) return { lines: ['nothing to confirm (wrong or expired token)'] };
      pending.delete(token);
      if (p.expires < Date.now()) return { lines: ['that confirmation expired; run the command again'] };
      return { lines: await p.run() };
    }

    default:
      return { lines: [`unknown command: ${cmd}. Type help.`] };
  }
}

const line = (cmd: string, args: string[]) => [cmd, ...args].join(' ');

import Link from "next/link";
import { connection } from "next/server";
import { auth } from "@/auth";
import { viewOnly as isViewOnly } from "@/lib/access/roles";
import { MainNav } from "@/components/dash/main-nav";
import { Button } from "@/components/ui/button";
import { DownloadButton } from "@/components/ui/download";
import { Input, Select } from "@/components/ui/field";
import { NotConnected } from "@/components/ui/not-connected";
import { Badge } from "@/components/ui/badge";
import { Panel } from "@/components/ui/panel";
import { PageHeader } from "@/components/ui/page-header";
import { cardTitle } from "@/lib/cards/data";
import { accessRow, canEditAccess, isPvaHead, pvaMachinesFor } from "@/lib/cards/parts/access";
import { ACTUAL_SOURCE } from "@/lib/cards/pva/actuals";
import { hasMachine, istDay, OTHER, type PvaCode, type PvaRow, type Shift } from "@/lib/cards/pva/logic";
import { entryState, loadRange, rulesNow } from "@/lib/cards/pva/load";
import { pvaFile } from "@/lib/cards/pva/render";
import { istStamp } from "@/lib/cards/v5/data";
import { db } from "@/lib/db";
import { plantOf } from "@/lib/plant-request";
import { ReasonForm, ReopenForm } from "./_entry";

// Plan vs Actual (MD 12-Dec-26, PROVISIONAL): where the shift supervisors give the reason for every planned line not met,
// from the phone on the shop floor. Each supervisor signs in with his / her own email ID and sees only his / her machines
// (Production Cards → Who sees which parts → Plan vs Actual machines) for the date and shift picked; section heads and the
// MD see every machine with the "Pending reasons" filter. Plan, actual and code are automatic and read only.
export const metadata = { title: "Plan vs Actual" };
export const instant = false;

const tone = (c: PvaCode) => (c === "Met" || c === "Extra" ? "good" : c === "" ? "neutral" : "critical");
const n2 = (n: number | null) => (n === null ? "–" : n.toFixed(2));
const p1 = (n: number | null) => (n === null ? "–" : `${n.toFixed(1)} %`);

export default async function PlanVsActual({ params, searchParams }: { params: Promise<{ plant: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const plant = await plantOf(params);
  const user = (await auth())?.user;
  const shell = (body: React.ReactNode) => (
    <>
      <header className="sticky top-(--bar,0px) z-20 border-b border-line-2 bg-surface print:static">
        <MainNav plant={plant} />
      </header>
      <main className="w-full flex-1 space-y-3 px-3 py-3 sm:px-6">
        <PageHeader title="Plan vs Actual (PROVISIONAL)" subtitle="Plan from the latest Production Card, actual from the SFG dashboard production entry (never Grid). Give the reason for every line not met." />
        {body}
      </main>
    </>
  );
  if (!user?.email)
    return shell(
      <p className="text-md">
        Sign in with your own email ID to enter reasons.{" "}
        <Link className="text-accent underline" href={`/login?callbackUrl=${encodeURIComponent(`/${plant}/cards/plan-actual`)}`}>
          Sign in
        </Link>
      </p>,
    );
  const machines = pvaMachinesFor(user, await accessRow(db, user.email));
  if (!machines.length && !canEditAccess(user)) return shell(<p className="text-md">No machines are given to {user.email} for Plan vs Actual. The MD gives them in Production Cards → Who sees which parts.</p>);
  const head = isPvaHead(machines);
  const viewOnly = isViewOnly(user); // a view-only login ("cards", "capgoods") reads the reasons, never enters them

  const sp = await searchParams;
  const str = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const day = /^\d{4}-\d{2}-\d{2}$/.test(str("date")) ? str("date") : istDay();
  const shift: Shift = str("shift") === "N" ? "N" : "D";
  const pendingOnly = head && str("pending") === "1";

  const rules = await rulesNow(plant);
  const [d] = await loadRange(plant, day, day, rules);
  const { limit, past, reopened, locked } = await entryState(plant, day, shift, rules);
  const mine = d.rows.filter((r) => hasMachine(machines, r.machine));
  const shown = pendingOnly ? mine.filter((r) => r.pending) : mine;
  const byMachine = [...Map.groupBy(shown, (r) => r.machine)];
  const pendingN = mine.filter((r) => r.pending).length;
  const q = (o: Record<string, string>) => `/${plant}/cards/plan-actual?${new URLSearchParams(o)}`;
  const cardView = `/${plant}/cards/plan-actual/card?${new URLSearchParams({ date: day })}`;
  const cardPdf = `/${plant}/cards/pdf?${new URLSearchParams({ card: "pva", date: day, name: pvaFile(d.issue?.cardNo ?? null, day, plant) })}`;

  const sum = (rs: PvaRow[], f: (r: PvaRow) => number | null) => (rs.some((r) => f(r) !== null) ? rs.reduce((s, r) => s + (f(r) ?? 0), 0) : null);

  return shell(
    <>
      <form method="get" className="flex flex-wrap items-end gap-3" aria-label="Date and shift">
        <label className="grid gap-1 text-label">
          Date
          <Input type="date" name="date" defaultValue={day} />
        </label>
        <label className="grid gap-1 text-label">
          Shift
          <Select name="shift" defaultValue={shift}>
            <option value="D">Day</option>
            <option value="N">Night</option>
          </Select>
        </label>
        {head && (
          <label className="flex items-center gap-2 text-label">
            <input type="checkbox" name="pending" value="1" defaultChecked={pendingOnly} /> Pending reasons only ({pendingN})
          </label>
        )}
        <Button type="submit">Show</Button>
        <span className="ml-auto flex gap-3 text-label">
          <a className="text-accent underline" href={cardView} target="_blank" rel="noreferrer">
            Card of {day}
          </a>
          <DownloadButton link href={cardPdf} name={`${pvaFile(d.issue?.cardNo ?? null, day, plant)}.pdf`}>
            PDF
          </DownloadButton>
        </span>
      </form>

      <p className="text-label text-ink-2">
        Plan: {d.issue ? `KHG – ${cardTitle(d.issue)} (issued ${d.issue.issueDate}, Rev ${d.issue.rev})` : "no Production Card covers this date"} · Met limit: {rules.metLimitPct === null ? "MD to set" : `${rules.metLimitPct} %`} · Entry
        open until: {limit ? istStamp(limit) : "no limit set (MD to set)"}
        {reopened.length > 0 && ` · reopened until ${istStamp(reopened[0].until)} by ${reopened[0].by}`}
        {!head && ` · your machines: ${machines.join(", ")}`}
      </p>

      {!d.connected && (
        <NotConnected message="Actual production is not connected yet.">
          Actual comes from the {ACTUAL_SOURCE}. Until it is connected, Actual, Diff, % and Code stay blank and no reason is asked. The plan below is the Production Card&apos;s.
        </NotConnected>
      )}

      {byMachine.length === 0 && <p className="text-md">{pendingOnly ? "No reasons pending." : "Nothing planned on your machines for this date."}</p>}

      <div className="grid gap-4 lg:grid-cols-2">
        {byMachine.map(([machine, rs]) => {
          const plan = rs.reduce((s, r) => s + r.plan, 0);
          const actual = sum(rs, (r) => r.actual);
          return (
            <Panel key={machine} id={`m-${machine.replace(/\W+/g, "-")}`} title={machine} aside={<span className="text-label text-ink-2">{rs[0].section}</span>}>
              <div className="mb-2 flex flex-wrap gap-x-4 text-label">
                <span>Shift {shift === "D" ? "Day" : "Night"}</span>
                <span>Plan {n2(plan)} {rs[0].unit}</span>
                <span>Actual {n2(actual)}</span>
                <span>Pending {d.connected ? rs.filter((r) => r.pending).length : "–"}</span>
              </div>
              <ul className="divide-y divide-line-2 rounded-panel border border-line-2">
                {rs.map((r) => (
                  <li key={`${r.prodOrder}|${r.stage}`} className="px-3 py-2">
                    <div className="flex flex-wrap items-baseline gap-x-3">
                      <span className="font-semibold">{r.prodOrder}</span>
                      <span className="text-label text-ink-2">{r.what}</span>
                      {r.code && <Badge tone={tone(r.code)}>{r.code}</Badge>}
                    </div>
                    <div className="mt-1 flex flex-wrap gap-x-4 text-label tabular-nums">
                      <span>Plan {n2(r.plan)}</span>
                      <span>Actual {n2(r.actual)}</span>
                      <span>Diff {n2(r.diff)}</span>
                      <span>{p1(r.pct)}</span>
                    </div>
                    {r.reason && (
                      <div className="mt-1 text-label text-ink-2">
                        {r.reason.reason}
                        {r.reason.remark && ` – ${r.reason.remark}`} · {r.reason.enteredBy} · {istStamp(r.reason.enteredAt)}
                      </div>
                    )}
                    {r.needs && !viewOnly && (
                      <ReasonForm
                        line={{ day, shift, machine: r.machine, prodOrder: r.prodOrder, stage: r.stage }}
                        reasons={rules.reasons}
                        other={OTHER}
                        initial={r.reason ? { reason: r.reason.reason, remark: r.reason.remark } : null}
                        locked={locked(r.machine)}
                      />
                    )}
                  </li>
                ))}
              </ul>
            </Panel>
          );
        })}
      </div>

      {head && past && !viewOnly && (
        <Panel id="reopen" title="Reopen entry" subtitle="Entry for this date and shift is past the limit. Reopen it for a machine or all machines; every reopening is logged.">
          <ReopenForm day={day} shift={shift} machines={[...new Set(d.rows.map((r) => r.machine))]} />
        </Panel>
      )}
      {head && !pendingOnly && pendingN > 0 && (
        <p className="text-label">
          <Link className="text-accent underline" href={q({ date: day, shift, pending: "1" })}>
            Show only the {pendingN} lines with reasons pending
          </Link>
        </p>
      )}
    </>,
  );
}

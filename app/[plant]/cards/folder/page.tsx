import { Accordion } from "@/components/ui/accordion";
import { forPlant } from "@/lib/plants";
import Link from "next/link";
import { connection } from "next/server";
import { auth } from "@/auth";
import { MainNav } from "@/components/dash/main-nav";
import { InnerTabs } from "@/components/flow/page";
import { pageClass, PageHeader } from "@/components/ui/page-header";
import { Panel } from "@/components/ui/panel";
import { DownloadButton } from "@/components/ui/download";
import { ServerTable } from "@/components/table/server-table";
import { cachedCards5, cachedIssues, cachedSupply } from "@/lib/cached";
import { cardTitle } from "@/lib/cards/data";
import { ddMonYy } from "@/lib/cards/calendar";
import { accessRow, canEditAccess, partsFor } from "@/lib/cards/parts/access";
import { PART3_TITLE, PARTS, partFile, type PartDef } from "@/lib/cards/parts/defaults";
import { istDay } from "@/lib/cards/pva/logic";
import { daysFrom } from "@/lib/cards/pva/load";
import { pvaFile } from "@/lib/cards/pva/render";
import { buildModel } from "@/lib/cards/v5/model";
import { machineCards, no2File } from "@/lib/cards/v5/no2";
import { card5File, PART3 } from "@/lib/cards/v5/render";
import { rmjList } from "@/lib/cards/v5/supply3";
import { db } from "@/lib/db";
import { plantOf } from "@/lib/plant-request";
import { AccessForm } from "./_access";

// Production Cards (MD 12-Dec-26, "COMPLETE folder structure"): one common tab in place of the Drive folders. One entry
// per issue ("KHG – Production Card No. n" · issue date · Rev · Club & Run data time), newest on top, withdrawn ones marked
// with the reason; inside it Parts 1 to 15 with the MD's names, each a link that opens the card (view + PDF download).
// Each person signs in with his / her own email ID and sees only the parts given to that email (lib/cards/parts/access.ts).
export const metadata = { title: "Production Cards" };
export const instant = false;

type Link = { label: string; view: string; pdf: string };

export default async function ProductionCardsFolder({ params, searchParams }: { params: Promise<{ plant: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const plant = await plantOf(params);
  const user = (await auth())?.user;
  const shell = (body: React.ReactNode, subtitle = "Every issue of the Production Card with its parts. View only; earlier issues stay in the version list.") => (
    <>
      <header className="sticky top-(--bar,0px) z-20 border-b border-line-2 bg-surface print:static">
        <MainNav plant={plant} />
      </header>
      <main className={pageClass}>
        <PageHeader title="Production Cards" subtitle={subtitle} />
        {body}
      </main>
    </>
  );
  if (!user?.email)
    return shell(
      <p className="text-md">
        Sign in with your own email ID to see your cards.{" "}
        <Link className="text-accent underline" href={`/login?callbackUrl=${encodeURIComponent(`/${plant}/cards/folder`)}`}>
          Sign in
        </Link>
      </p>,
    );
  const allowed = partsFor(user, await accessRow(db, user.email));
  const editor = canEditAccess(user);
  if (!allowed.size && !editor) return shell(<p className="text-md">No cards are given to {user.email}. The MD gives access to the Production Cards.</p>);

  const issues = await cachedIssues(plant);
  const sp = await searchParams;
  const issue = issues.find((i) => String(i.id) === sp.issue) ?? issues[0];
  const data = issue ? await cachedCards5(plant, issue.id) : null;
  const q = (o: Record<string, string>) => new URLSearchParams(o).toString();
  const id = String(issue?.id ?? "");
  const v5 = (no: number, extra: Record<string, string> = {}) => `/${plant}/cards/production?${q({ issue: id, card: String(no), ...extra })}`;
  const pdf = (card: string, name: string, extra: Record<string, string> = {}) => `/${plant}/cards/pdf?${q({ card, issue: id, name, ...extra })}`;

  // Parts 3–8 need the card model for their machine and justification cards; built only when one of them is open to this person.
  const needModel = data && PARTS.some((p) => allowed.has(p.key) && p.no >= 3 && p.no <= 8);
  const m = needModel ? buildModel(data) : null;
  const rmj = m && allowed.has("3.rmj") ? rmjList(m, await cachedSupply(plant, issue!.id)) : [];
  const links = (p: PartDef): { head?: Link; groups?: { title: string; links: Link[] }[] } => {
    if (!data || !issue) return {};
    const cn = issue.cardNo;
    if (p.key === "pva") {
      // One file per date of the running card, up to today, newest first (MD 12-Dec-26).
      const today = istDay();
      const last = issue.periodEnd && issue.periodEnd < today ? issue.periodEnd : today;
      const dates = issue.d0 <= last ? daysFrom(issue.d0, last).reverse() : [];
      return { groups: [{ title: `Plan vs Actual – one file per date (entry: Production → Plan vs Actual)`, links: dates.map((d) => ({ label: pvaFile(cn, d, plant), view: `/${plant}/cards/plan-actual/card?${q({ date: d })}`, pdf: `/${plant}/cards/pdf?${q({ card: "pva", date: d, name: pvaFile(cn, d, plant) })}` })) }] };
    }
    if (p.no <= 2) return { head: { label: p.name, view: v5(p.no), pdf: pdf(`v5-${p.no}`, card5File(p.no, data, plant)) } };
    if (p.key === "3.issue") return { head: { label: p.name, view: v5(3), pdf: pdf("v5-3", card5File(3, data, plant)) } };
    if (p.key === "3.supply" || p.key === "3.drum") {
      const x = PART3.find((y) => y.view === (p.key === "3.drum" ? "drum" : "supply"))!;
      return { head: { label: p.name, view: v5(3, { view: x.view }), pdf: pdf("v5-3", x.file(cn, plant), { view: x.view }) } };
    }
    if (p.key === "3.rmj") return { groups: [{ title: p.name, links: rmj.map((r) => ({ label: r.key, view: v5(3, { view: "rmj", machine: r.key }), pdf: pdf("v5-3", r.key, { view: "rmj", machine: r.key }) })) }] };
    if ((p.no <= 8 || p.no === 61) && m)
      return {
        groups: [
          { title: "1 For process head", links: [{ label: card5File(p.no, data, plant), view: v5(p.no), pdf: pdf(`v5-${p.no}`, card5File(p.no, data, plant)) }] },
          { title: "2 For machine", links: machineCards(m, p.no).map((x) => ({ label: no2File(m, p.no, "machine", x.name), view: v5(p.no, { view: "machine", machine: x.name }), pdf: pdf(`v5-${p.no}`, no2File(m, p.no, "machine", x.name), { view: "machine", machine: x.name }) })) },
          { title: "3 For inspection", links: [{ label: no2File(m, p.no, "insp", ""), view: v5(p.no, { view: "insp" }), pdf: pdf(`v5-${p.no}`, no2File(m, p.no, "insp", ""), { view: "insp" }) }] },
        ],
      };
    if (p.no === 9) return { head: { label: forPlant(plant, `9_KGP_Labour_Card_No${cn ?? "–"}`), view: `/${plant}/cards/labour?${q({ issue: id })}`, pdf: pdf("labour", forPlant(plant, `9_KGP_Labour_Card_No${cn ?? "–"}`)) } };
    return { head: { label: partFile(p.no, cn, plant), view: `/${plant}/cards/production/part?${q({ part: String(p.no), issue: id })}`, pdf: pdf(`p-${p.no}`, partFile(p.no, cn, plant)) } };
  };
  const LinkRow = ({ l }: { l: Link }) => (
    <li className="flex flex-wrap items-baseline gap-x-3">
      <a className="text-accent underline" href={l.view} target="_blank" rel="noreferrer">
        {l.label}
      </a>
      <DownloadButton link href={l.pdf} name={`${l.label}.pdf`}>
        PDF
      </DownloadButton>
    </li>
  );
  // Poly Park (MD 15-Dec-26): "Part 6A – HT Taping" is its own card after Part 6, open to whoever has Part 6.
  const shown = PARTS.filter((p) => allowed.has(p.key)).flatMap((p) => (plant === "dhulagori" && p.key === "6" ? [{ ...p, name: "Part 6 – HT Insulation" }, { ...p, key: "6A", no: 61, name: "Part 6A – HT Taping" }] : [p]));
  const withdrawn = (i: (typeof issues)[number]) => i.checks?.withdrawn ?? null;
  const entry = (i: (typeof issues)[number]) => `KHG – ${cardTitle(i)} · ${ddMonYy(i.issueDate)} · Rev ${i.rev}`;
  // One table per tab: two tables each sized to the window pushed each other and the page jumped (user, 17-Dec-26).
  const tabs = [{ id: "cards", label: "Cards" }, ...(editor ? [{ id: "access", label: "Who sees which parts" }, { id: "access-log", label: "Access changes" }] : [])];
  const tab = tabs.find((t) => t.id === sp.tab)?.id ?? "cards";

  return shell(
    <>
      {tabs.length > 1 && <InnerTabs label="Tables" tabs={tabs} current={tab} href={(t) => `?${q({ ...(typeof sp.issue === "string" ? { issue: sp.issue } : {}), tab: t.id })}`} />}
      {tab === "cards" && (issue && data ? (
        <Panel
          id="issue"
          title={entry(issue)}
          subtitle={`Club & Run data ${data.readAt.club ?? "–"} · SFG data ${data.readAt.sfg ?? "–"}${withdrawn(issue) ? ` · Withdrawn – ${withdrawn(issue)!.why}` : ""}${issue.review ? " · for review (not confirmed yet)" : ""}`}
        >
          {!shown.length && <p className="text-md">No parts are given to {user.email}.</p>}
          <ol className="space-y-3">
            {shown.map((p, k) => {
              const l = links(p);
              const first3 = p.no === 3 && shown.findIndex((x) => x.no === 3) === k;
              return (
                <li key={p.key}>
                  {first3 && <div className="font-semibold">{PART3_TITLE}</div>}
                  <div className={p.no === 3 ? "ml-4" : ""}>
                    {!p.built ? (
                      <span>
                        {forPlant(plant, p.name)} <span className="text-ink-2">– to be built</span>
                      </span>
                    ) : l.head ? (
                      <div>
                        <span className="font-semibold">{forPlant(plant, p.name)}</span> <span className="text-label text-ink-2">· For: {p.forWho}</span>
                        <ul className="ml-4 mt-1">
                          <LinkRow l={l.head} />
                        </ul>
                      </div>
                    ) : (
                      <div>
                        <span className="font-semibold">{forPlant(plant, p.name)}</span> <span className="text-label text-ink-2">· For: {p.forWho}</span>
                        {l.groups?.map((g) => (
                          <div key={g.title} className="ml-4 mt-1">
                            <div className="text-label font-semibold text-ink-2">{g.title}</div>
                            <ul className="ml-4">{g.links.length ? g.links.map((x) => <LinkRow key={x.view} l={x} />) : <li className="text-ink-2">–</li>}</ul>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        </Panel>
      ) : (
        <p className="text-md">No Production Card has been issued yet.</p>
      ))}
      {tab === "cards" && issues.length > 0 && (
        <Panel id="versions" title="Version list" subtitle="Newest on top. Only the latest issue opens by default.">
          <ul className="space-y-1">
            {issues.map((i) => (
              <li key={i.id} className="flex flex-wrap gap-x-3">
                <Link className={i.id === issue?.id ? "font-semibold" : "text-accent underline"} href={`/${plant}/cards/folder${i.id === issues[0].id ? "" : `?issue=${i.id}`}`}>
                  {entry(i)}
                </Link>
                {withdrawn(i) && <span className="text-critical">Withdrawn – {withdrawn(i)!.why}</span>}
              </li>
            ))}
          </ul>
        </Panel>
      )}
      {tab === "access" && (
          <Panel id="access" title="Who sees which parts" subtitle="Each person signs in with the email ID below and sees only these parts. A person not in the list sees nothing; the admin and directors see all.">
            <div className="mb-3">
              <Accordion title="Give or change a person\'s access"><AccessForm parts={PARTS.map((p) => ({ key: p.key, name: p.no === 3 ? `Part 3 – ${forPlant(plant, p.name)}` : p.name }))} /></Accordion>
            </div>
            <ServerTable name="card-access" machineCode="ALL" />
          </Panel>
      )}
      {tab === "access-log" && (
          <Panel id="access-log" title="Access changes" subtitle="Every change, with its date and who made it.">
            <ServerTable name="card-access-log" machineCode="ALL" />
          </Panel>
      )}
    </>,
  );
}

import { Accordion } from "@/components/ui/accordion";
import { InnerTabs } from "@/components/flow/page";
import { Phone } from "lucide-react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { ServerTable } from "@/components/table/server-table";
import { Badge } from "@/components/ui/badge";
import { Panel } from "@/components/ui/panel";
import { Stat, Stats } from "@/components/ui/stat";
import { can, rolesWith } from "@/lib/access/roles";
import { db } from "@/lib/db";
import { billDetail } from "@/lib/dist/data";
import { isStage, mayFollow, STAGES } from "@/lib/dist/followup";
import { billBalance } from "@/lib/dist/formulas";
import { int } from "@/lib/format";
import { ContactEntry, OwnerEntry } from "../../_forms";
import { DistFrame, distFresh, money, requireDistUser } from "../../_shell";

export const metadata = { title: "Bill – Distribution projects" };
export const instant = false;

// One table per page: its tables are tabs (CLAUDE.md).
const TABS = [
  { id: "dist-bill-log", label: "Follow-up log", note: "Every contact: who was met or called, what was said, the next action and date" },
  { id: "dist-bill-allocations", label: "Allocation", note: "Receipts matched to this bill by Accounts in ERP" },
  { id: "dist-bill-notes", label: "Credit and debit notes", note: undefined },
  { id: "dist-bill-changes", label: "Changes", note: "Every change made on the website: who, when, old and new value" },
] as const;

/**
 * One bill (guide section 2 /dist/bill/[billNo], phase P1): its figures from ERP, the follow-up (owner, stage, next
 * date), the entry form for those who may update it, then the full log, the allocation, the notes and every change.
 */
export default async function DistBillPage({ params, searchParams }: { params: Promise<{ billNo: string }>; searchParams: Promise<{ tab?: string | string[] }> }) {
  await connection();
  const raw = (await params).billNo;
  let billNo = raw;
  try {
    billNo = decodeURIComponent(raw);
  } catch {} // a bill no with a bare "%" is taken as written
  const user = await requireDistUser(`/dist/bill/${encodeURIComponent(billNo)}`);
  const bill = await billDetail(db, billNo).catch(() => null);
  if (!bill || !isStage(bill.stage)) notFound();
  const md = can(user, "approve");
  const assign = can(user, "edit.distOwner");
  const [fresh, owners] = await Promise.all([
    distFresh(["dist_bill"]),
    assign ? db.user.findMany({ where: { role: { in: rolesWith("edit.distFollowup") } }, select: { id: true, name: true, email: true }, orderBy: { email: "asc" } }) : [],
  ]);
  const check = billBalance(bill);
  const asked = (await searchParams).tab;
  const tab = TABS.find((t) => t.id === asked) ?? TABS[0];
  return (
    <DistFrame
      gaps={["A follow-up mail is not sent from this page: send it from your mailbox and log it above with mode “mail”."]}
      title={`Bill ${bill.billNo}`}
      subtitle={`${bill.project}${bill.state ? `, ${bill.state}` : ""}${bill.client ? ` · ${bill.client}` : ""}. Amount, allocated and balance are ERP's and are never changed here; the website keeps the owner, the stage, the next date and the log.`}
      updated={fresh.updated}
      back={{ href: "/dist/followup", label: "Bill follow-up" }}
    >
      <Stats>
        <Stat label={`${bill.type} bill of ${bill.billDate}`} value={money(bill.amount)} note={`Party bill no: ${bill.partyBillNo ?? "–"}`} />
        <Stat label="Allocated" value={money(bill.allocated)} note={`CN ${money(bill.cn)} · DN ${money(bill.dn)}`} />
        <Stat label="Balance (ERP)" value={money(bill.balance)} note={Math.abs(check - bill.balance) < 1 ? undefined : `Amount − allocated − CN + DN gives ${money(check)}: formula to confirm`} />
        <Stat label="Days open" value={bill.balance > 0 ? int(bill.daysOpen) : "Paid"} />
      </Stats>
      <Accordion id="followup" icon={<Phone className="size-4" aria-hidden />} title="Follow-up" badge={<Badge tone={bill.stage === STAGES[0] ? "critical" : bill.stage === "Released" ? "good" : "neutral"}>{bill.stage}</Badge>} hint={`Owner: ${bill.owner ?? "No owner"} · Next date: ${bill.nextDate ?? "not set"}`}>
        <p className="mb-3 text-label text-ink-2">
          Owner: <span className="font-semibold text-ink">{bill.owner ?? "No owner"}</span> · Project HOD: {bill.hod ?? "not set"} · Next date: {bill.nextDate ?? "not set"}
        </p>
        {mayFollow({ id: user.id, md, follow: can(user, "edit.distFollowup") }, bill) ? (
          <ContactEntry key={bill.stage} billNo={bill.billNo} stage={bill.stage} md={md} />
        ) : (
          <p className="text-label text-ink-2">Only this bill&apos;s follow-up owner, the project&apos;s HOD or the MD can log a contact and move the stage.</p>
        )}
        {assign && (
          <div className="mt-6">
            <OwnerEntry billNo={bill.billNo} ownerUserId={bill.ownerUserId} owners={owners.map((o) => ({ id: o.id, label: o.name ?? o.email }))} />
          </div>
        )}
      </Accordion>
      <InnerTabs label="Tables" tabs={[...TABS]} current={tab.id} href={(t) => `?tab=${t.id}`} />
      <Panel id="log" title={tab.label} subtitle={tab.note}>
        <ServerTable key={tab.id} name={tab.id} machineCode="DIST" plant="kgp" scopeKey={bill.billNo} />
      </Panel>
      {/* shortcut: no mail is sent from the bill page (guide section 7, Gmail); build it with the Email ID Master once the MD allows sending from here. */}
    </DistFrame>
  );
}

import { notFound } from "next/navigation";
import { connection } from "next/server";
import { ServerTable } from "@/components/table/server-table";
import { Badge, Panel, Stat } from "@/components/ui/panel";
import { can, rolesWith } from "@/lib/access/roles";
import { db } from "@/lib/db";
import { billDetail } from "@/lib/dist/data";
import { isStage, mayFollow, STAGES } from "@/lib/dist/followup";
import { billBalance } from "@/lib/dist/formulas";
import { int } from "@/lib/format";
import { ContactEntry, OwnerEntry } from "../../_forms";
import { DistFrame, distFresh, Gaps, money, requireDistUser } from "../../_shell";

export const metadata = { title: "Bill – Distribution projects" };
export const instant = false;

/**
 * One bill (guide section 2 /dist/bill/[billNo], phase P1): its figures from ERP, the follow-up (owner, stage, next
 * date), the entry form for those who may update it, then the full log, the allocation, the notes and every change.
 */
export default async function DistBillPage({ params }: { params: Promise<{ billNo: string }> }) {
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
  const table = (name: "dist-bill-log" | "dist-bill-allocations" | "dist-bill-notes" | "dist-bill-changes") => <ServerTable name={name} machineCode="DIST" plant="kgp" scopeKey={bill.billNo} />;
  return (
    <DistFrame
      title={`Bill ${bill.billNo}`}
      subtitle={`${bill.project}${bill.state ? `, ${bill.state}` : ""}${bill.client ? ` · ${bill.client}` : ""}. Amount, allocated and balance are ERP's and are never changed here; the website keeps the owner, the stage, the next date and the log.`}
      updated={fresh.updated}
      back={{ href: "/dist/followup", label: "Bill follow-up" }}
    >
      <div className="grid grid-cols-2 gap-x-6 gap-y-4 rounded-panel border border-line-2 bg-surface p-5 sm:grid-cols-4">
        <Stat label={`${bill.type} bill of ${bill.billDate}`} value={money(bill.amount)} note={`Party bill no: ${bill.partyBillNo ?? "–"}`} />
        <Stat label="Allocated" value={money(bill.allocated)} note={`CN ${money(bill.cn)} · DN ${money(bill.dn)}`} />
        <Stat label="Balance (ERP)" value={money(bill.balance)} note={Math.abs(check - bill.balance) < 1 ? undefined : `Amount − allocated − CN + DN gives ${money(check)}: formula to confirm`} />
        <Stat label="Days open" value={bill.balance > 0 ? int(bill.daysOpen) : "Paid"} />
      </div>
      <Panel id="followup" title="Follow-up" aside={<Badge tone={bill.stage === STAGES[0] ? "critical" : bill.stage === "Released" ? "good" : "neutral"}>{bill.stage}</Badge>}>
        <p className="mb-4 text-label text-ink-2">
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
      </Panel>
      <Panel id="log" title="Follow-up log" subtitle="Every contact: who was met or called, what was said, the next action and date">
        {table("dist-bill-log")}
      </Panel>
      <Panel id="allocation" title="Allocation" subtitle="Receipts matched to this bill by Accounts in ERP">
        {table("dist-bill-allocations")}
      </Panel>
      <Panel id="notes" title="Credit and debit notes">
        {table("dist-bill-notes")}
      </Panel>
      <Panel id="changes" title="Changes" subtitle="Every change made on the website: who, when, old and new value">
        {table("dist-bill-changes")}
      </Panel>
      {/* shortcut: no mail is sent from the bill page (guide section 7, Gmail); build it with the Email ID Master once the MD allows sending from here. */}
      <Gaps items={["A follow-up mail is not sent from this page: send it from your mailbox and log it above with mode “mail”."]} />
    </DistFrame>
  );
}

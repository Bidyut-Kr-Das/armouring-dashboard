import { connection } from "next/server";
import { notFound } from "next/navigation";
import { FileText } from "lucide-react";
import { FlowPage } from "@/components/flow/page";
import { tableProps } from "@/components/table/server-table";
import { db } from "@/lib/db";
import { mayWriteGtp } from "@/lib/gtp/desk";
import { ownNameOf } from "@/lib/access/own-dockets";
import { contractGtp, isContractRecord } from "@/lib/tender/contract-gtp";
import { formulaOpens } from "@/lib/tender/own";
import { prismaDb } from "@/lib/tender/sql";
import { requireFlowUser } from "../../flow/_auth";
import { FlowFrame } from "../../flow/_frame";
import { ContractChangesTable } from "../_contract-gtp";

export const metadata = { title: "Contract GTP: changes and benefits" };

// Link 2 of a contract's GTP (Puja, 18-Dec-26): every change a clause lets us take, with its clause and benefit, accepted or rejected one by
// one. The GTP (Link 1, app/api/contract/gtp-view) follows the decisions; its PDF is the client's copy.
export default async function ContractGtpChanges({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const sp = await searchParams;
  const record = typeof sp.record === "string" ? sp.record : "";
  const user = await requireFlowUser(`/contract/gtp-changes?record=${encodeURIComponent(record)}`);
  if (ownNameOf(user.email) || !record || !(await isContractRecord(prismaDb(db), record)) || !(await formulaOpens(prismaDb(db), user, "tq-contract-gtp", "gtpRecord", record))) notFound();
  const g = await contractGtp(prismaDb(db), record, "proposed");
  const n = g ? g.items.length : 0;
  const notes = (g?.notes ?? []).filter((x) => x.startsWith("Benefit points"));
  return (
    <FlowFrame>
      <FlowPage
        title={`Contract GTP changes: ${g?.contract ?? ""}`}
        subtitle={<>{g ? `${g.party}${g.docket && g.docket !== g.contract ? `, enquiry ${g.docket}` : ""}. ${n} ${n === 1 ? "item" : "items"}. ` : "No finished GTP yet. "}
          Each change is proposed from a clause of the tender or order. Accept keeps it in the GTP, Reject puts the GTP&apos;s own value back.{notes.length ? ` ${notes.join(". ")}.` : ""}</>}
        back={{ href: "/contract/contract-gtp", label: "Contract GTP" }}
        actions={<a href={`/api/contract/gtp-view?record=${encodeURIComponent(record)}`} target="_blank" rel="noopener noreferrer" className="press inline-flex h-8 items-center gap-1.5 rounded-lg bg-surface px-3 text-md font-medium text-ink edge hover:bg-hover"><FileText className="size-4" aria-hidden />Open the GTP</a>}
      >
        <ContractChangesTable props={await tableProps({ name: "tq-contract-gtp-changes", machineCode: "FLOW", plant: "kgp", scopeKey: record })} record={record} mayWrite={mayWriteGtp(user)} />
      </FlowPage>
    </FlowFrame>
  );
}

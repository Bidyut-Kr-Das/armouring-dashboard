import { connection } from "next/server";
import { FlowPage } from "@/components/flow/page";
import { tableProps } from "@/components/table/server-table";
import { db } from "@/lib/db";
import { mayApprove, mayEdit } from "@/lib/legal/rules";
import { subjectChoices } from "@/lib/legal/store";
import { requireFlowUser } from "../../flow/_auth";
import { FlowFrame } from "../../flow/_frame";
import { CardsTable } from "../_cards";

export const metadata = { title: "Legal action cards" };
export const instant = false;

const one = (v: string | string[] | undefined) => (typeof v === "string" && v ? v : null);

/** Open cards first; ?subject=<name> opens on one subject, ?card=<id> opens that card. */
export default async function LegalCardsPage({ searchParams }: PageProps<"/legal/cards">) {
  await connection();
  const user = await requireFlowUser("/legal/cards");
  const q = await searchParams;
  const subject = one(q.subject);
  const [subjects, props] = await Promise.all([
    subjectChoices(db, user),
    tableProps({ name: "legal-cards", machineCode: "LEGAL", plant: "kgp", initialFilters: { open: ["true"], ...(subject && { subject: [subject] }) } }),
  ]);
  const card = one(q.card);
  return (
    <FlowFrame>
      <FlowPage title="Legal action cards" subtitle="What the MD must do, what the manager will do, and what information is still needed. A card closes only with proof.">
        <CardsTable key={`${subject}:${card}`} props={props} subjects={subjects} rights={{ write: mayEdit(user), approve: mayApprove(user) }} openCard={card && /^\d{1,18}$/.test(card) ? card : null} subjectId={subjects.find((s) => s.name === subject)?.id ?? ""} />
      </FlowPage>
    </FlowFrame>
  );
}

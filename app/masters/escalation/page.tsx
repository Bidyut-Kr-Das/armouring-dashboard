import { connection } from "next/server";
import { auth } from "@/auth";
import { FlowPage } from "@/components/flow/page";
import { Panel } from "@/components/ui/panel";
import { fullAccess } from "@/lib/access/roles";
import { dbFor } from "@/lib/db";
import { dpSettings } from "@/lib/drum-purchase/data";
import { FlowFrame } from "../../flow/_frame";
import { MatrixEditor } from "./_form";

// Masters > Escalation matrix (user, 23-Dec-26): a root master. Who a late PO is escalated to, after how many days, and
// the app user each level is linked to; the level's mail and WhatsApp number are that user's. Changed by the admin and
// the developers only; everyone else who opens Masters reads it. Used by Purchase > Packing material > Drum.
export const metadata = { title: "Masters – Escalation matrix" };
export const instant = false;

export default async function EscalationMatrixPage() {
  await connection();
  const [session, s] = await Promise.all([auth(), dpSettings()]);
  const mayEdit = fullAccess(session?.user?.role);
  const linked = s.escalation.map((l) => l.userId).filter((id): id is string => !!id);
  // The whole user list only for those who can change the master; readers get the linked users' names alone.
  const users = await dbFor("kgp").user.findMany({ where: mayEdit ? {} : { id: { in: linked } }, select: { id: true, name: true, email: true, mobile: true }, orderBy: { email: "asc" } });
  const [a, b] = s.escalation;
  return (
    <FlowFrame>
      <FlowPage title="Escalation matrix" subtitle="Late PO deliveries: who it is escalated to, after how many days past the PO due date, and the user each level is linked to">
        <Panel id="matrix" title="PO delivery escalation" subtitle="Used on the Purchase page (Packing material, Drum). Mail and WhatsApp go to the linked user's own address and number">
          {mayEdit ? (
            <MatrixEditor
              start={{ to1: a?.to ?? "", days1: String(a?.afterDays ?? 2), user1: a?.userId ?? "", to2: b?.to ?? "", days2: String(b?.afterDays ?? 5), user2: b?.userId ?? "" }}
              users={users.map((u) => ({ id: u.id, label: u.name ? `${u.name} (${u.email})` : u.email, email: u.email, whatsapp: !!u.mobile }))}
            />
          ) : (
            <p className="text-label text-ink-2">
              {s.escalation.map((l) => `${l.to}: once due date + ${l.afterDays} days is over · ${users.find((u) => u.id === l.userId)?.name ?? (l.userId ? "linked user" : "no user linked")}`).join(" · ")}
              {" · Only the admin and the developers can change this."}
            </p>
          )}
        </Panel>
      </FlowPage>
    </FlowFrame>
  );
}

import { connection } from "next/server";
import { auth } from "@/auth";
import { FlowPage } from "@/components/flow/page";
import { tableProps } from "@/components/table/server-table";
import { fullAccess } from "@/lib/access/roles";
import { dbFor } from "@/lib/db";
import { ESCALATION_SECTIONS, loadMatrix } from "@/lib/escalation/matrix";
import { loadNotify } from "@/lib/escalation/send";
import { FlowFrame } from "../../flow/_frame";
import { AddPersonButton, MatrixPanel, SendingSettings } from "./_panel";

// Masters > Escalation matrix (user, 23-Dec-26): a root master. The people an escalation goes to, each a name linked to
// an app user; a row opens the person: which section is escalated to them, at which level, after how many days. Changed
// by the admin and the developers only; everyone else who opens Masters reads it. Sections: lib/escalation/matrix.ts.
export const metadata = { title: "Masters – Escalation matrix" };
export const instant = false;

export default async function EscalationMatrixPage() {
  await connection();
  const [session, m, notify] = await Promise.all([auth(), loadMatrix(), loadNotify()]);
  const mayEdit = fullAccess(session?.user?.role);
  // The user list only for those who can change the master.
  const users = mayEdit ? await dbFor("kgp").user.findMany({ select: { id: true, name: true, email: true, mobile: true }, orderBy: { email: "asc" } }) : [];
  const nameOf = new Map(m.people.map((p) => [p.id, p.name]));
  const pick = users.map((u) => ({ id: u.id, label: u.name ? `${u.name} (${u.email})` : u.email, email: u.email, whatsapp: !!u.mobile }));
  const sending = { off: "off: an escalation is recorded, nothing is sent", test: "on test: every message goes to the test user", on: "on" }[notify.mode];
  return (
    <FlowFrame>
      <FlowPage title="Escalation matrix" subtitle="The people an escalation goes to. Open a person to see where it is escalated to them, and at which level" updated={`Mail and WhatsApp sending is ${sending}`}
        actions={
          mayEdit ? (
            <>
              <SendingSettings start={notify} users={pick} />
              <AddPersonButton />
            </>
          ) : undefined
        }
      >
        <MatrixPanel
          props={await tableProps({ name: "master-escalation", machineCode: "MASTERS", plant: "kgp" })}
          sections={ESCALATION_SECTIONS.map((s) => ({ ...s, steps: (m.sections[s.key] ?? []).map((x) => ({ ...x, name: nameOf.get(x.personId) ?? "" })) }))}
          users={pick}
          mayEdit={mayEdit}
        />
      </FlowPage>
    </FlowFrame>
  );
}

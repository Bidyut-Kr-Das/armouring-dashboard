import { connection } from "next/server";
import { FlowPage } from "@/components/flow/page";
import { ServerTable } from "@/components/table/server-table";
import { NotConnected } from "@/components/ui/not-connected";
import { db } from "@/lib/db";
import { NOT_READY, ready } from "@/lib/marketing/read";
import { prismaDb } from "@/lib/tender/sql";
import { requireFlowUser } from "../flow/_auth";
import { FlowFrame } from "../flow/_frame";

export const metadata = { title: "Contacts" };
export const instant = false;

/** WhatsApp contacts by party and the company they relate to (user, 16-Dec-26): view only, filled by `npm run import:contacts`. */
export default async function ContactsPage() {
  await connection();
  await requireFlowUser("/contacts");
  return (
    <FlowFrame>
      <FlowPage title="Contacts" subtitle="WhatsApp contacts by party, with the company they relate to: Laser, GMD or others. Match status Verify: the party is a weak match, check it before messaging.">
        {(await ready(prismaDb(db), "master_contact")) ? (
          <ServerTable name="master-contacts" machineCode="CONTACTS" plant="kgp" />
        ) : (
          <NotConnected message={NOT_READY("20261216160000_master_contact")}>The contacts show once the migration is applied and the sheet is imported.</NotConnected>
        )}
      </FlowPage>
    </FlowFrame>
  );
}

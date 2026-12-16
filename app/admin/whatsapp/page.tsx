import { notFound } from "next/navigation";
import { connection } from "next/server";
import { auth } from "@/auth";
import { ServerTable } from "@/components/table/server-table";
import { can } from "@/lib/access/roles";
import { MISC_TABLES } from "@/lib/tables/defs-misc";
import { AdminPage } from "../_page";

// The WhatsApp log (user, 16-Dec-26): admins only, here, in proxy.ts (page grants) and by the table's `roles` at /api/tables.
export const metadata = { title: "WhatsApp log" };

// Signed-in page reading live data: rendered per request, never prerendered.
export const instant = false;

export default async function WhatsAppLogPage() {
  await connection();
  if (!can((await auth())?.user, "edit.users")) notFound();
  return (
    <AdminPage title="WhatsApp log" subtitle="Every WhatsApp message sent, every reply received and how the AI read it, newest first. Message texts are kept from 16-Dec-26; messages from people we did not ask are not kept.">
      {/* def, not name: read per request, so a new row shows at once. */}
      <ServerTable def={MISC_TABLES["admin-whatsapp"]} machineCode="ADMIN" />
    </AdminPage>
  );
}

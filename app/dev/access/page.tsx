import { notFound } from "next/navigation";
import { connection } from "next/server";
import { auth } from "@/auth";
import { MainNav } from "@/components/dash/main-nav";
import { tableProps } from "@/components/table/server-table";
import { PageHeader } from "@/components/ui/page-header";
import { ACCESS_PAGES, ACCESS_SECTIONS, isDeveloper } from "@/lib/access/pages";
import { MISC_TABLES } from "@/lib/tables/defs-misc";
import { AccessPanel, AddPersonButton } from "./_panel";

export const metadata = { title: "Page access" };
export const instant = false;

/**
 * Developer panel (user, 15-Dec-26): who may open which page, and change things on it; and each person's role. Developers
 * only, not the admin (proxy.ts sends anyone else to /not-authorized; this check stands behind it). A row opens the person.
 */
export default async function AccessPage() {
  await connection();
  if (!isDeveloper((await auth())?.user)) notFound();
  const props = await tableProps({ def: MISC_TABLES["dev-access"], machineCode: "ADMIN" });
  return (
    <>
      <header className="sticky top-0 z-20 border-b border-line-2 bg-surface">
        <MainNav plant="kgp" />
      </header>
      <main className="flex w-full flex-1 flex-col gap-4 px-4 py-6 sm:px-6">
        <PageHeader
          title="Page access"
          subtitle={`Open a person to set their role and the ${ACCESS_PAGES.length} pages they can read or write. Pages they can't read are hidden from them.`}
          actions={<AddPersonButton />}
        />
        <AccessPanel props={props} sections={ACCESS_SECTIONS} />
      </main>
    </>
  );
}

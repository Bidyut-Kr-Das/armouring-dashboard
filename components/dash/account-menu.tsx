import Link from "next/link";
import { auth } from "@/auth";
import { InstallApp } from "@/components/install-app";
import { Avatar } from "@/components/ui/avatar";
import { buttonClass } from "@/components/ui/button";
import { Popover } from "@/components/ui/popover";
import { ACCESS_SECTIONS, canRead, isDeveloper } from "@/lib/access/pages";
import { roleLabel } from "@/lib/access/roles";

/** Right end of every top bar: "Sign in", or the signed-in account with its role and Sign out. */
export async function AccountMenu() {
  const session = await auth();
  if (!session)
    return (
      <Link href="/login" className={buttonClass("secondary")}>
        Sign in
      </Link>
    );
  const name = session.user?.name || session.user?.email || "";
  return (
    <>
      <button type="button" popoverTarget="account-menu" aria-label={`Account: ${name}`} className="press flex size-9 items-center justify-center rounded-full outline-offset-2 hover:ring-2 hover:ring-white/40">
        <Avatar name={session.user?.name} email={session.user?.email} image={session.user?.image} size={30} />
      </button>
      <Popover id="account-menu">
        <div className="px-2 py-1.5">
          <div className="truncate text-label font-medium">{session.user?.name ?? "Signed in"}</div>
          <div className="truncate text-caption font-normal text-ink-2">{session.user?.email}</div>
          <div className="mt-1 text-caption font-normal text-ink-2">{roleLabel(session.user?.role)}</div>
        </div>
        {[
          ...(isDeveloper(session.user) ? [{ key: "/dev/access", label: "Page access" }] : []),
          ...ACCESS_SECTIONS.find((x) => x.key === "admin")!.pages.filter((p) => canRead(session.user, p.key)),
        ].map((l) => (
          <Link key={l.key} href={l.key} className="flex h-8 w-full items-center rounded-control px-2 text-label hover:bg-ground">
            {l.label}
          </Link>
        ))}
        <InstallApp className="flex h-8 w-full items-center rounded-control px-2 text-left text-label hover:bg-ground" />
        <form action="/logout" method="post">
          <button type="submit" className="flex h-8 w-full items-center rounded-control px-2 text-left text-label text-critical hover:bg-ground">
            Sign out
          </button>
        </form>
      </Popover>
    </>
  );
}

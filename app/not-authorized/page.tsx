import { LockKeyhole, Mail } from "lucide-react";
import Link from "next/link";
import { connection } from "next/server";
import { auth } from "@/auth";
import { Avatar } from "@/components/ui/avatar";
import { buttonClass } from "@/components/ui/button";
import { firstPage } from "@/lib/access/pages";
import { roleDef } from "@/lib/access/roles";
import { db } from "@/lib/db";

export const metadata = { title: "No access" };
export const instant = false;

/** Where proxy.ts sends a reader without the page (or, with ?change=1, without the right to change it). Says who to ask. */
export default async function NotAuthorized({ searchParams }: PageProps<"/not-authorized">) {
  await connection();
  const [session, { change }] = await Promise.all([auth(), searchParams]);
  const user = session?.user;
  const developers = await db.user.findMany({ where: { role: "developer" }, select: { name: true, email: true }, orderBy: { name: "asc" } });
  const home = firstPage(user);
  const title = change ? "This page is view only for you" : home ? "You don't have access to this page" : "Your account has no pages yet";
  const line = change
    ? "You can open it, but changing anything here needs write access."
    : home
      ? "It's hidden from your menu. A developer can give you access."
      : "A developer decides which pages each person can open. Ask one to set yours up.";
  const subject = encodeURIComponent(`Dashboard access for ${user?.email ?? "my account"}`);

  return (
    <main className="flex flex-1 items-center justify-center px-4 py-12">
      <div className="w-full max-w-[440px]">
        <span className="mb-5 inline-flex size-11 items-center justify-center rounded-full bg-primary-tint text-primary">
          <LockKeyhole className="size-5" aria-hidden />
        </span>
        <h1 className="text-page text-balance">{title}</h1>
        <p className="mt-2 text-label text-ink-2 text-pretty">{line}</p>

        {developers.length > 0 && (
          <section aria-labelledby="ask" className="mt-8">
            <h2 id="ask" className="text-caption text-ink-2">
              Ask a developer
            </h2>
            <ul className="mt-2 divide-y divide-line border-y border-line">
              {developers.map((d) => (
                <li key={d.email}>
                  <a href={`mailto:${d.email}?subject=${subject}`} className="group flex h-11 items-center gap-3 text-label hover:text-primary">
                    <Avatar name={d.name} email={d.email} size={24} />
                    <span className="min-w-0 flex-1 truncate">{d.name ?? d.email}</span>
                    <Mail className="size-4 text-ink-3 group-hover:text-primary" aria-hidden />
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}

        <div className="mt-8 flex flex-wrap items-center gap-2">
          {home && (
            <Link href={home} className={buttonClass("primary")}>
              Go to my pages
            </Link>
          )}
          {user ? (
            <form action="/logout" method="post">
              <button type="submit" className={buttonClass("secondary")}>
                Sign in as someone else
              </button>
            </form>
          ) : (
            <Link href="/login" className={buttonClass("secondary")}>
              Sign in
            </Link>
          )}
        </div>

        {user && (
          <p className="mt-6 flex items-center gap-2 text-caption text-ink-3">
            <Avatar name={user.name} email={user.email} image={user.image} size={20} />
            Signed in as {user.email} ({roleDef(user.role).label})
          </p>
        )}
      </div>
    </main>
  );
}

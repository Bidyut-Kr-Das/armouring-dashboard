import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import { z } from "zod";
import { db } from "@/lib/db";
import { verifyPassword } from "@/lib/password";
import { mobilePasswordLogin, setPasswordWithCode } from "@/lib/auth/mobile-login";
import { apiPageOf, canRead, canWrite, firstPage, isOpenPath, pageKeyOf, type Grants } from "@/lib/access/pages";
import { logUsage } from "@/lib/access/usage-log";

import { ownMayCall, ownMayOpen, ownNameOf, ownPages } from "@/lib/access/own-dockets";
import { closedApi } from "@/lib/access/columns";

const credentialsSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  password: z.string().min(1).max(200), // same cap as sign-up; stops huge inputs reaching scrypt
});

/** Google sign-in only when its OAuth keys are configured; otherwise the button is hidden. */
export const googleEnabled = !!(process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET);

export const { handlers, auth, signIn, signOut } = NextAuth({
  // Credentials requires JWT sessions; roles ride on the token.
  // Signed in until Logout (user, 21-Dec-26): 400 days, the longest a browser keeps a cookie, renewed each day the app is used.
  // A person can be signed out of every device from /dev/access (users.signed_out_at).
  session: { strategy: "jwt", maxAge: 400 * 24 * 60 * 60 },
  // Own cookie names: browsers share localhost cookies across ports, so another Auth.js
  // app on this machine would otherwise overwrite our session ("no matching decryption secret").
  cookies: Object.fromEntries(
    (["sessionToken", "callbackUrl", "csrfToken", "pkceCodeVerifier", "state", "nonce"] as const).map((k) => [k, { name: `arm.${k}` }]),
  ),
  pages: { signIn: "/login", error: "/login" },
  providers: [
    ...(googleEnabled ? [Google] : []),
    Credentials({
      credentials: { email: {}, password: {} },
      async authorize(raw) {
        const parsed = credentialsSchema.safeParse(raw);
        if (!parsed.success) return null;
        const { email, password } = parsed.data;
        const user = await db.user.findUnique({ where: { email } });
        // Same null for unknown email, Google-only account, and wrong password.
        if (!user?.passwordHash || !(await verifyPassword(password, user.passwordHash))) return null;
        await db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date(), lastProvider: "credentials" } });
        return { id: user.id, email: user.email, name: user.name, role: user.role };
      },
    }),
    // Mobile number (user, 21-Dec-26): number and password, or number, WhatsApp code and a new password (lib/auth/mobile-login.ts).
    Credentials({
      id: "mobile",
      credentials: { mobile: {}, password: {}, code: {} },
      async authorize(raw) {
        const parsed = z.object({ mobile: z.string().max(20), password: z.string().min(1).max(200), code: z.string().max(10).optional() }).safeParse(raw);
        if (!parsed.success) return null;
        const { mobile, password, code } = parsed.data;
        const user = code ? await setPasswordWithCode(mobile, code, password) : await mobilePasswordLogin(mobile, password);
        if (!user) return null;
        await db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date(), lastProvider: "mobile" } });
        return { id: user.id, email: user.email, name: user.name, role: user.role };
      },
    }),
  ],
  // Every sign-in goes to the usage log (/admin/usage), with the account as the users table has it.
  events: {
    async signIn({ user, account }) {
      const email = user.email?.toLowerCase();
      const row = email ? await db.user.findUnique({ where: { email }, select: { id: true, email: true, name: true } }).catch(() => null) : null;
      await logUsage(row ?? { email, name: user.name }, { kind: "login", screen: "/login", what: account?.provider ?? null });
    },
  },
  callbacks: {
    // Google accounts are linked by email, so only accept Google-verified emails.
    // Any Google account whose email Google has verified (user, 18-Dec-26): a new account opens nothing until a developer gives it pages.
    async signIn({ account, profile }) {
      if (account?.provider !== "google") return true;
      if (profile?.email_verified !== true) return false;
      return true;
    },
    async jwt({ token, account }) {
      if (account?.provider === "google" && token.email) {
        const email = token.email.toLowerCase();
        const row = await db.user.upsert({
          where: { email },
          // role: the table's default, viewer; no pages until a developer grants them. The picture is refreshed at each sign-in.
          create: { email, name: token.name, image: token.picture ?? null, lastProvider: "google", lastLoginAt: new Date() },
          // passwordHash: null: Google proved who owns this email, so a password someone else registered for it stops working.
          update: { lastLoginAt: new Date(), lastProvider: "google", passwordHash: null, ...(token.picture ? { image: token.picture } : {}) },
        });
        token.sub = row.id;
      }
      // Signed in with a password (email or mobile), not Google: only such a session is asked to set a new one after a reset.
      if (account) token.byPassword = account.provider !== "google";
      // The role lives only in the users table and is read on every request, so a change there applies at once.
      if (token.sub) {
        const u = await db.user.findUnique({ where: { id: token.sub }, select: { email: true, signedOutAt: true, mustSetPassword: true, role: true, factoryRights: true, factoryCustom: true, image: true, pages: { select: { page: true, write: true } } } });
        // Signed out everywhere on /dev/access after this session began, or the person is gone: the session ends.
        if (!u || (u.signedOutAt && !account && (token.iat ?? 0) * 1000 < u.signedOutAt.getTime())) return null; // a sign-in now is a new session
        token.role = u?.role ?? "viewer";
        token.mustSetPassword = !!token.byPassword && u.mustSetPassword;
        token.factoryRights = u?.factoryCustom ? u.factoryRights : null;
        // Page grants (lib/access/pages.ts) ride on the token, read fresh like the role: a change on /dev/access applies at once.
        token.pages = Object.fromEntries((u?.pages ?? []).map((p) => [p.page, p.write ? "write" : "read"])) as Grants;
        // Kept to the dockets allocated to him (user, 17-Dec-26; lib/access/own-dockets.ts): the Enquiry desk is his only page, whatever is granted; of the column sets, those given to him but costing.
        token.own = ownNameOf(u?.email);
        if (token.own) token.pages = ownPages(token.pages);
        token.picture = u?.image ?? token.picture;
      }
      return token;
    },
    session({ session, token }) {
      if (token.sub) session.user.id = token.sub;
      session.user.role = token.role ?? "viewer";
      session.user.factoryRights = token.factoryRights ?? null;
      session.user.pages = token.pages ?? {};
      session.user.own = token.own ?? null;
      session.user.mustSetPassword = !!token.mustSetPassword;
      session.user.image = token.picture ?? null;
      return session;
    },
    // proxy.ts: every page and page API (lib/access/pages.ts). Signed out -> sign-in. A page the reader may not open, or a
    // change (a server action posts to its page) the reader may not make -> /not-authorized; an API answers 403.
    authorized({ auth, request }) {
      const { pathname, search } = request.nextUrl;
      const api = pathname.startsWith("/api/");
      const key = api ? apiPageOf(pathname) : pageKeyOf(pathname);
      if (api && auth?.user?.own && !ownMayCall(pathname)) return Response.json({ error: "Not authorized." }, { status: 403 });
      if (api && key === undefined) return true; // tables, jobs, assistant: the route checks its caller
      if (!api && isOpenPath(pathname)) return true;
      const user = auth?.user;
      if (!user) return api ? Response.json({ error: "Sign in first." }, { status: 401 }) : Response.redirect(new URL(`/login?callbackUrl=${encodeURIComponent(pathname + search)}`, request.nextUrl));
      // Password reset on /dev/access (user, 22-Dec-26): signed in with the temporary password, nothing opens until they set their own.
      if (pathname === "/set-password" || pathname === "/set-password/save") return true; // both send away anyone with no reset pending
      if (user.mustSetPassword) return api ? Response.json({ error: "Set your new password first." }, { status: 403 }) : Response.redirect(new URL("/set-password", request.nextUrl));
      if (pathname === "/") return Response.redirect(new URL(firstPage(user) ?? "/not-authorized", request.nextUrl));
      // the APIs of a column set not given to this reader (lib/access/columns.ts)
      if (api && closedApi(user, pathname)) return Response.json({ error: "Not authorized: these columns are not given to you." }, { status: 403 });
      if (!api && user.own && !ownMayOpen(pathname)) return request.headers.has("next-action") ? Response.json({ error: "Not authorized." }, { status: 403 }) : Response.redirect(new URL("/not-authorized", request.nextUrl));
      const change = request.method !== "GET" && request.method !== "HEAD";
      if (change ? canWrite(user, key ?? null) : canRead(user, key ?? null)) return true;
      // A server action (JS) gets a plain 403: its form shows the error; the top bar already says "View only" on such a page.
      if (api || request.headers.has("next-action")) return Response.json({ error: change ? "View only: you can open this page but not change it." : "Not authorized." }, { status: 403 });
      return Response.redirect(new URL(`/not-authorized${change ? "?change=1" : ""}`, request.nextUrl));
    },
  },
});

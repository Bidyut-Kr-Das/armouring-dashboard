export { auth as proxy } from "@/auth";

// Every page and page API is checked (auth.ts authorized, lib/access/pages.ts); not Next's own files or public assets.
export const config = {
  matcher: ["/((?!_next/|favicon.ico|.*\\.(?:png|jpg|jpeg|svg|webp|ico|txt|xml|js|css|woff2?)$).*)"],
};

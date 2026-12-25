export { auth as proxy } from "@/auth";

// Every page and page API is checked (auth.ts authorized, lib/access/pages.ts); left out are only Next's own files and the
// folders of public/. Never by file extension: /api/.../1.js reached its route with no sign-in that way (25-Dec-26).
export const config = {
  matcher: ["/((?!_next/|brand/|khg/|favicon\\.ico$).*)"],
};

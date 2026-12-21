/**
 * Where to go after sign-in. Auth.js sends a full URL (http://host/admin); we keep only its path,
 * so a crafted link can never send people to another site.
 */
export function safeReturnPath(callbackUrl?: string | null) {
  if (!callbackUrl) return "/";
  try {
    const u = new URL(callbackUrl, "http://local");
    return u.pathname.startsWith("/") && !u.pathname.startsWith("//") ? u.pathname + u.search : "/";
  } catch {
    return "/";
  }
}

/** The same page with other choices, keeping where to go after sign-in. */
export function loginHref(callbackUrl: string | undefined | null, q: Record<string, string>) {
  const sp = new URLSearchParams(q);
  if (callbackUrl) sp.set("callbackUrl", callbackUrl);
  return `/login?${sp}`;
}

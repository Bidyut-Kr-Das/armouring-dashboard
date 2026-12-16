import { signOut } from "@/auth";

/** Sign out as a plain form post, not a server action: proxy.ts refuses posts on a page the reader may only view. */
export async function POST() {
  await signOut({ redirectTo: "/login" });
}

import "server-only";
import type { Session } from "next-auth";
import { auth } from "@/auth";
import { VIEW_ONLY } from "../access/roles.ts";

// Who may change the Production Cards (user, 14-Dec-26): the "cards" role views and downloads them, never changes them.
// Every card write (server actions under app/[plant]/cards) asks cardEditUser() first; stricter checks (MD only, section head) stay after it.

/** The role that only views and downloads the cards (lib/access/roles.ts). */
export const VIEW_ONLY_ROLE = "cards";
export const VIEW_ONLY_MESSAGE = VIEW_ONLY;
export const SIGN_IN_MESSAGE = "Sign in to change the cards.";

export type CardEditor = Session["user"];

/** Why this reader may not change the cards; null when the guard lets him through. `signIn` is the signed-out message. */
export function cardEditRefusal(user: { role?: string | null } | null | undefined, signIn = SIGN_IN_MESSAGE): string | null {
  if (!user) return signIn;
  if (user.role === VIEW_ONLY_ROLE) return VIEW_ONLY_MESSAGE;
  return null;
}

/** The signed-in user who may change the cards, or the reason he may not (a string). */
export async function cardEditUser(signIn = SIGN_IN_MESSAGE): Promise<CardEditor | string> {
  const user = (await auth())?.user;
  return cardEditRefusal(user, signIn) ?? user!;
}

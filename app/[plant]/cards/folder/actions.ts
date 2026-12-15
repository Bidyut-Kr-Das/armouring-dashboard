"use server";

import { revalidatePath } from "next/cache";
import { logUsage } from "@/lib/access/usage-log";
import { cardEditUser } from "@/lib/cards/edit-guard";
import { canEditAccess, setAccess } from "@/lib/cards/parts/access";
import { db } from "@/lib/db";

export type AccessFormValue = { email: string; name: string; parts: string[]; pvaMachines: string[]; note: string };

/** The MD (or the admin) gives a person his / her parts; no parts = removed from the list. Logged with the date. */
export async function saveAccess(f: AccessFormValue): Promise<string | null> {
  const user = await cardEditUser();
  if (typeof user === "string") return user; // signed out, or the view-only "cards" role
  if (!canEditAccess(user)) return "Only the MD or the admin can change who sees the cards.";
  const email = f.email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return "Enter the person's email ID.";
  const by = user.email ?? user.name ?? "unknown";
  const r = await setAccess(db, { ...f, email }, by);
  if (!r.changed) return "Nothing changed.";
  await logUsage(user, { kind: "edit", screen: "/cards/folder", what: `card access ${email}`, field: "parts", new: { parts: f.parts, pvaMachines: f.pvaMachines } });
  revalidatePath("/[plant]/cards/folder", "page");
  return null;
}

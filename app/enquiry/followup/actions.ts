"use server";

import { changed } from "@/lib/cached";
import { db } from "@/lib/db";
import { isEditField, updateField, type EditResult } from "@/lib/tender/enquiry-edit";
import { followupOf } from "./_who";

/** One edit from the WhatsApp form: no sign-in, the link is the permission. Same checks, write and audit as the list (the person as actor). */
export async function editFromFollowup(token: string, _docket: string, field: string, value: string | null): Promise<EditResult> {
  const who = await followupOf(token);
  if (!who) return { success: false, error: "This link has expired or the docket is no longer allocated to you. Use the link in the latest message." };
  if (!isEditField(field) || field === "allocatedTo") return { success: false, error: "Invalid request" };
  try {
    const r = await updateField(db, `${who.name} (WhatsApp follow-up)`, who.docket, field, value);
    if (r.success) changed();
    return r;
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Unexpected error" };
  }
}

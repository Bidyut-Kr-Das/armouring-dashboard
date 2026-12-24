"use server";

import { requireFlowUser } from "../../flow/_auth";
import { readDocket } from "./_docket";

/** A docket's details for the enquiry list's side window (user, 16-Dec-26): the same rights and content as its own page. `part`: its cable (C) or conductor (CO) part only. */
export async function openDocket(docket: string, part?: string | null) {
  if (typeof docket !== "string") return null;
  return readDocket(docket, await requireFlowUser(`/enquiry/docket/${encodeURIComponent(docket)}`), typeof part === "string" ? part : null);
}

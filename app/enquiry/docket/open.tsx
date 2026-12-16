"use server";

import { requireFlowUser } from "../../flow/_auth";
import { readDocket } from "./_docket";

/** A docket's details for the enquiry list's side window (user, 16-Dec-26): the same rights and content as its own page. */
export async function openDocket(docket: string) {
  if (typeof docket !== "string") return null;
  return readDocket(docket, await requireFlowUser(`/enquiry/docket/${encodeURIComponent(docket)}`));
}

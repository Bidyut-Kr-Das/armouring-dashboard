// Meeting Board records (MD's handover 22-Dec-26, section 6): two collections, kept as his board on claude.ai keeps them,
// one JSON document per (collection, id) in meeting_doc. `briefs` is everything the manager writes and the MD taps
// (proposals, requests, briefs, the assistant tile); `closed` is the subjects closed for good.
// Both boards stay in use (handover: run in parallel): meeting_sync (MCP, lib/mcp/server.ts) keeps them in step.
import type { PrismaClient } from "../generated/prisma/client.ts";
import { docStore } from "../legal/docs.ts";

export const MEETING_COLLECTIONS = ["briefs", "closed"] as const;

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.round(v) : 0);

export const meetingDocs = docStore({
  collections: MEETING_COLLECTIONS,
  // same columns as legal_doc
  table: (db: Pick<PrismaClient, "meetingDoc">) => db.meetingDoc as unknown as PrismaClient["legalDoc"],
  name: "Meeting Board",
  // Reopen deletes a closed subject: the sync must pass that on, or the next sync closes it again
  deletes: true,
  // the board's documents carry `at` (ms) when written there; a change made here is stamped updatedAt
  stamp: (d) => Math.max(num(d.updatedAt), num(d.at)),
});

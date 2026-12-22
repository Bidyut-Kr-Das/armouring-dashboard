// Meeting Board (MD's mail 22-Dec-26, "Meeting Board – full context, UI and rules"): the board he uses in the Claude app,
// shown in the dashboard with the same screens. Step 1 of his handover: the board's own page (templates/meeting-board/
// board.html, its HTML, CSS and script as they are) on made-up data. Its first script, "DEMO ADAPTER", is the only seam:
// steps 2 and 3 replace it with calls to our server (Google Calendar and the board's records), nothing else.
// Light only (data-theme on its <html>), as every page ported from the MD's apps (docs/khg-apps-rules.md section 7).
import { readFile } from "node:fs/promises";
import path from "node:path";
import { isDeveloper } from "../access/pages.ts";
import { isMd, MD_EMAIL } from "../khg/md.ts";

type U = { email?: string | null; role?: string | null } | null | undefined;
/**
 * Who may open the board: the MD, by his own login (the admin role is shared by several people).
 * shortcut: a developer opens it too, to build it, while the data is made-up; MD only before step 2 puts his calendar and mail extracts here.
 */
export const mayOpenBoard = (user: U) => isMd(user) || isDeveloper(user);

// The repository is public: the staff addresses the board works with are settings, never in the code.
const address = (name: string, fallback: string) => (process.env[name]?.trim() || fallback).replace(/[^\w.@+-]/g, "");

/** The board's page, with the addresses it works with filled in. */
export async function boardHtml(): Promise<string> {
  const html = await readFile(path.join(process.cwd(), "templates", "meeting-board", "board.html"), "utf8");
  const fill: Record<string, string> = {
    __MD_CAL__: MD_EMAIL,
    __SEC_CAL__: address("MEETING_SEC_CALENDAR", "md.sec@example.com"),
    __CONVENOR__: address("MEETING_CONVENOR_EMAIL", "convenor@example.com"),
    __FYI_ORG__: address("MEETING_FYI_ORGANISER", "fyi@example.com"),
  };
  return html.replace(/__(?:MD_CAL|SEC_CAL|CONVENOR|FYI_ORG)__/g, (k) => fill[k]);
}

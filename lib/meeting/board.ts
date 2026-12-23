// Meeting Board (MD's mail 22-Dec-26, "Meeting Board – full context, UI and rules"): the board he uses in the Claude app,
// shown in the dashboard with the same screens. The page is his own (templates/meeting-board/board.html: its HTML, CSS
// and script as they are); only the two services it used through Claude are ours (./shim.ts): his Google Calendar
// (./calendar.ts) and the board's records (./docs.ts). No made-up data: what is not connected shows as not connected.
// Light only (data-theme on its <html>), as every page ported from the MD's apps (docs/khg-apps-rules.md section 7).
import { readFile } from "node:fs/promises";
import path from "node:path";
import { isDeveloper } from "../access/pages.ts";
import { isMd, MD_EMAIL } from "../khg/md.ts";
import { BOARD_SHIM } from "./shim.ts";

type U = { email?: string | null; role?: string | null } | null | undefined;
/**
 * Who may open the board, read its records or touch the calendar: the MD, by his own login (not a role: admin is shared
 * by several people; it holds his calendar and mail extracts), and the developers (user, 23-Dec-26): they built it, hold
 * its data and keys already, and cannot debug a page they cannot open. Before that the MD alone (handover test 9).
 */
export const mayOpenBoard = (user: U) => isMd(user) || isDeveloper(user);
export const MD_BOARD_ONLY = "The Meeting Board opens only for the MD.";

// The repository is public: the staff addresses the board works with are settings, never in the code.
const address = (name: string) => (process.env[name]?.trim() ?? "").replace(/[^\w.@+-]/g, "");

/** The board's page, with its connection to this server and the addresses it works with filled in. */
export async function boardHtml(): Promise<string> {
  const html = await readFile(path.join(process.cwd(), "templates", "meeting-board", "board.html"), "utf8");
  const fill: Record<string, string> = {
    __MD_CAL__: MD_EMAIL,
    // unset = no such calendar: booking a meeting is then refused by ./calendar.ts, and the page says it was not saved
    __SEC_CAL__: address("MEETING_SEC_CALENDAR") || "not-set@invalid",
    __CONVENOR__: address("MEETING_CONVENOR_EMAIL") || "not-set@invalid",
    __FYI_ORG__: address("MEETING_FYI_ORGANISER") || "not-set@invalid",
  };
  return html.replace("<!--ADAPTER-->", BOARD_SHIM).replace(/__(?:MD_CAL|SEC_CAL|CONVENOR|FYI_ORG)__/g, (k) => fill[k]);
}

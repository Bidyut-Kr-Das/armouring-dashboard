import { auth } from "@/auth";
import { mayOpenBoard, MD_BOARD_ONLY } from "@/lib/meeting/board";
import { calendarCall, CalendarError } from "@/lib/meeting/calendar";

export const maxDuration = 60;

// The board's calendar calls (lib/meeting/calendar.ts): list_events, create_event, update_event. The MD only: each call
// is his own tap on the page, and a booking sends real invites, so no one else, a developer included, gets through.
//   POST /management/meeting/calendar { tool, args }  -> { payload } | { code, error }
export async function POST(req: Request) {
  if (!mayOpenBoard((await auth())?.user)) return Response.json({ code: "blocked_by_policy", error: MD_BOARD_ONLY }, { status: 403 });
  const b = (await req.json().catch(() => null)) as { tool?: unknown; args?: unknown } | null;
  try {
    return Response.json(await calendarCall(b?.tool, b?.args), { headers: { "cache-control": "no-store" } });
  } catch (e) {
    const err = e instanceof CalendarError ? e : new CalendarError("upstream_error", "The calendar call failed.");
    return Response.json({ code: err.code, error: err.message }, { status: err.code === "bad_request" ? 400 : 502 });
  }
}

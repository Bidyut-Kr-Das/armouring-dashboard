// Meeting Board calendar (MD's handover 22-Dec-26, section 5): the three calls the board made through Claude's Google
// Calendar connector (list_events, create_event, update_event), with the same inputs and answers, on our server.
// Google is reached as the MD himself, scope calendar.events: by his own one-time consent (MEETING_GOOGLE_TOKEN_JSON), or
// else the app's service account with domain-wide delegation (as lib/mail/gmail.ts). Only two calendars: his own and the secretary's.
// Called only from the MD's own tap on the page (app/management/meeting/calendar/route.ts): nothing here runs by itself.
import { randomUUID } from "node:crypto";
import { google, type calendar_v3 } from "googleapis";
import { z } from "zod";
import { MD_EMAIL } from "../khg/md.ts";

const TZ = "Asia/Kolkata";
/** The board sends times as it shows them, in India time without a zone: "2026-12-23T11:00:00". Never parsed here (the server runs in UTC). */
const local = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/);
const calendarId = z.string().email().max(120);
const level = z.enum(["ALL", "NONE"]).optional();

const LIST = z.object({ calendarId, startTime: local, endTime: local });
const CREATE = z.object({
  calendarId,
  summary: z.string().trim().min(1).max(300),
  startTime: local,
  endTime: local,
  description: z.string().max(20_000).optional(),
  attendees: z.array(z.object({ email: z.string().email().max(120) })).max(60).optional(),
  notificationLevel: level,
  addGoogleMeetUrl: z.boolean().optional(),
  overrideReminders: z.array(z.object({ method: z.enum(["popup", "email"]), minutes: z.number().int().min(0).max(40_320) })).max(5).optional(),
});
const UPDATE = z.object({
  calendarId,
  eventId: z.string().min(1).max(1024),
  summary: z.string().trim().min(1).max(300).optional(),
  startTime: local.optional(),
  endTime: local.optional(),
  description: z.string().max(20_000).optional(),
  notificationLevel: level,
});

/** A refusal the board's script knows by its code (templates/meeting-board/board.html onErr). */
export class CalendarError extends Error {
  code: string;
  constructor(code: "server_not_connected" | "upstream_error" | "bad_request", message: string) {
    super(message);
    this.code = code;
  }
}

/** The calendars the board may read and book on: the MD's own and the secretary's (MEETING_SEC_CALENDAR). */
export const boardCalendars = () => [MD_EMAIL, process.env.MEETING_SEC_CALENDAR?.trim().toLowerCase()].filter((c): c is string => !!c);

/** A Google event as the board reads it (the connector's field names). */
export function toBoardEvent(e: calendar_v3.Schema$Event) {
  return {
    id: e.id,
    summary: e.summary ?? "",
    status: e.status ?? "confirmed",
    start: e.start,
    end: e.end,
    description: e.description ?? "",
    htmlLink: e.htmlLink ?? null,
    organizer: e.organizer ? { email: e.organizer.email ?? "", self: !!e.organizer.self } : undefined,
    attendees: (e.attendees ?? []).map((a) => ({ email: a.email ?? "", displayName: a.displayName ?? "", responseStatus: a.responseStatus ?? "" })),
    attachments: (e.attachments ?? []).map((a) => ({ title: a.title ?? "", fileUrl: a.fileUrl ?? "" })),
    conferenceUrl: e.hangoutLink ?? e.conferenceData?.entryPoints?.find((p) => p.entryPointType === "video")?.uri ?? null,
  };
}

const when = (t: string) => ({ dateTime: t, timeZone: TZ });
const updates = (l: "ALL" | "NONE" | undefined) => (l === "ALL" ? "all" : "none");

/** create_event as Google's insert. `requestId` names the Meet link request. */
export function insertParams(a: z.infer<typeof CREATE>, requestId: string): calendar_v3.Params$Resource$Events$Insert {
  return {
    calendarId: a.calendarId,
    sendUpdates: updates(a.notificationLevel),
    conferenceDataVersion: a.addGoogleMeetUrl ? 1 : 0,
    requestBody: {
      summary: a.summary,
      description: a.description,
      start: when(a.startTime),
      end: when(a.endTime),
      attendees: a.attendees,
      reminders: a.overrideReminders ? { useDefault: false, overrides: a.overrideReminders } : undefined,
      conferenceData: a.addGoogleMeetUrl ? { createRequest: { requestId, conferenceSolutionKey: { type: "hangoutsMeet" } } } : undefined,
    },
  };
}

/** update_event as Google's patch: only what the board sent changes. */
export function patchParams(a: z.infer<typeof UPDATE>): calendar_v3.Params$Resource$Events$Patch {
  return {
    calendarId: a.calendarId,
    eventId: a.eventId,
    sendUpdates: updates(a.notificationLevel),
    requestBody: {
      ...(a.summary ? { summary: a.summary } : {}),
      ...(a.description !== undefined ? { description: a.description } : {}),
      ...(a.startTime && a.endTime ? { start: when(a.startTime), end: when(a.endTime) } : {}),
    },
  };
}

export const CALENDAR_SCOPE = "https://www.googleapis.com/auth/calendar.events";

function client(): calendar_v3.Calendar {
  // The MD's own one-time Google consent (user, 22-Dec-26): MEETING_GOOGLE_TOKEN_JSON, made by npm run meeting:token with the
  // app's OAuth client (GOOGLE_CREDENTIALS_JSON, as lib/drive/oauth-drive.ts). It reaches his calendars only.
  const cred = process.env.GOOGLE_CREDENTIALS_JSON, tok = process.env.MEETING_GOOGLE_TOKEN_JSON;
  if (cred && tok) {
    const app = JSON.parse(cred) as { installed?: { client_id: string; client_secret: string }; web?: { client_id: string; client_secret: string } };
    const id = app.installed ?? app.web;
    const refresh = (JSON.parse(tok) as { refresh_token?: string }).refresh_token;
    if (!id || !refresh) throw new CalendarError("server_not_connected", "The calendar sign-in on this server is not complete.");
    const auth = new google.auth.OAuth2(id.client_id, id.client_secret);
    auth.setCredentials({ refresh_token: refresh });
    return google.calendar({ version: "v3", auth });
  }
  // Otherwise the service account acting as the MD (domain-wide delegation with this scope, granted by the Workspace admin).
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  const key = process.env.GOOGLE_SERVICE_ACCOUNT_KEY?.replace(/\\n/g, "\n");
  if (!email || !key) throw new CalendarError("server_not_connected", "The calendar sign-in is not set on this server.");
  const auth = new google.auth.JWT({ email, key, scopes: [CALENDAR_SCOPE], subject: MD_EMAIL });
  return google.calendar({ version: "v3", auth });
}

function parse<T>(schema: z.ZodType<T>, args: unknown): T {
  const r = schema.safeParse(args);
  if (!r.success) throw new CalendarError("bad_request", "The board sent something the calendar cannot take.");
  if (!boardCalendars().includes((r.data as { calendarId: string }).calendarId.toLowerCase())) throw new CalendarError("bad_request", "Not one of the board's calendars.");
  return r.data;
}

/** One call from the board. Answers as the connector did: { payload }. Throws CalendarError. */
export async function calendarCall(tool: unknown, args: unknown, api: () => calendar_v3.Calendar = client): Promise<{ payload: unknown }> {
  try {
    if (tool === "list_events") {
      const a = parse(LIST, args);
      const events: ReturnType<typeof toBoardEvent>[] = [];
      let pageToken: string | undefined;
      do {
        const r = await api().events.list({ calendarId: a.calendarId, timeMin: `${a.startTime}+05:30`, timeMax: `${a.endTime}+05:30`, timeZone: TZ, singleEvents: true, orderBy: "startTime", maxResults: 250, pageToken });
        events.push(...(r.data.items ?? []).map(toBoardEvent));
        pageToken = r.data.nextPageToken ?? undefined;
      } while (pageToken && events.length < 1500);
      return { payload: { events } };
    }
    if (tool === "create_event") {
      const r = await api().events.insert(insertParams(parse(CREATE, args), randomUUID()));
      return { payload: { event: toBoardEvent(r.data) } };
    }
    if (tool === "update_event") {
      const r = await api().events.patch(patchParams(parse(UPDATE, args)));
      return { payload: { event: toBoardEvent(r.data) } };
    }
    throw new CalendarError("bad_request", "Unknown calendar call.");
  } catch (e) {
    if (e instanceof CalendarError) throw e;
    const status = Number((e as { code?: unknown; status?: unknown })?.code ?? (e as { status?: unknown })?.status);
    const text = e instanceof Error ? e.message : "";
    console.error("[meeting] calendar", tool, status || "", text);
    // not allowed to act as the MD on the calendar (the admin grant is missing or was taken away)
    if (status === 401 || status === 403 || /unauthorized_client|invalid_grant|access_denied/i.test(text)) throw new CalendarError("server_not_connected", "The server is not allowed on the calendar.");
    throw new CalendarError("upstream_error", "Google Calendar did not take it.");
  }
}

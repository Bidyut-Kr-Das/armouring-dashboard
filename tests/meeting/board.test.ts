import { describe, expect, it, vi } from "vitest";
import { boardHtml, mayOpenBoard } from "../../lib/meeting/board.ts";
import { calendarCall, CalendarError, insertParams, patchParams, toBoardEvent } from "../../lib/meeting/calendar.ts";
import { meetingDocs } from "../../lib/meeting/docs.ts";
import { MD_EMAIL } from "../../lib/khg/md.ts";
import { handleRpc } from "../../lib/mcp/server.ts";

// Made-up records and a mocked Google only: the real board's data never comes near a test (MD's mail, 22-Dec-26).

type Row = { collection: string; docId: string; data: unknown; at: bigint; updatedBy: string | null };
/** meeting_doc in memory: the few calls lib/legal/docs.ts docStore makes. */
function fakeDb() {
  const rows: Row[] = [];
  const at = (w: { collection_docId: { collection: string; docId: string } }) => rows.findIndex((r) => r.collection === w.collection_docId.collection && r.docId === w.collection_docId.docId);
  const meetingDoc = {
    findMany: async ({ where }: { where: { collection: string } }) => rows.filter((r) => r.collection === where.collection).sort((a, b) => a.docId.localeCompare(b.docId)),
    findUnique: async ({ where }: { where: Parameters<typeof at>[0] }) => rows[at(where)] ?? null,
    upsert: async ({ where, create, update }: { where: Parameters<typeof at>[0]; create: Row; update: Partial<Row> }) => {
      const i = at(where);
      if (i < 0) rows.push({ ...create });
      else Object.assign(rows[i], update);
    },
    update: async ({ where, data }: { where: Parameters<typeof at>[0]; data: Partial<Row> }) => void Object.assign(rows[at(where)], data),
    deleteMany: async ({ where }: { where: { collection: string; docId: string } }) => {
      const i = rows.findIndex((r) => r.collection === where.collection && r.docId === where.docId);
      if (i >= 0) rows.splice(i, 1);
    },
  };
  const db = { meetingDoc, legalDoc: meetingDoc, $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn(db) };
  return { db: db as never, rows };
}
const CLAUDE = `MCP ${MD_EMAIL}`;
const send = (briefs: { id: string; data: Record<string, unknown> }[], closed: { id: string; data: Record<string, unknown> }[] = []) => [
  { collection: "briefs" as const, docs: briefs },
  { collection: "closed" as const, docs: closed },
];

describe("who opens the Meeting Board", () => {
  it("is the MD's own login, not a role (handover test 9), and the developers, who debug it (user, 23-Dec-26)", () => {
    expect(mayOpenBoard({ email: MD_EMAIL })).toBe(true);
    expect(mayOpenBoard({ email: ` ${MD_EMAIL.toUpperCase()} ` })).toBe(true);
    for (const role of ["admin", "director", "viewer"]) expect(mayOpenBoard({ email: "someone@example.com", role }), role).toBe(false);
    expect(mayOpenBoard({ email: "someone@example.com", role: "developer" })).toBe(true);
    expect(mayOpenBoard(null)).toBe(false);
  });
  it("lets only the MD's own Claude connection sync the records", async () => {
    const call = (by: string) => handleRpc({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "meeting_sync", arguments: { collections: send([]) } } }, fakeDb().db, { role: "admin" }, by) as Promise<{ result: { isError?: boolean } }>;
    expect((await call("MCP admin@example.com")).result.isError).toBe(true);
    expect((await call(CLAUDE)).result.isError).toBeUndefined();
  });
});

describe("the board's page", () => {
  it("carries our connection, the addresses from settings and no made-up data", async () => {
    vi.stubEnv("MEETING_SEC_CALENDAR", "sec@example.com");
    const html = await boardHtml();
    vi.unstubAllEnvs();
    expect(html).toContain('"/management/meeting"');
    expect(html).toContain("'sec@example.com'");
    expect(html).not.toMatch(/__[A-Z_]+__|<!--ADAPTER-->|DEMO|Person A/);
    expect(html).toContain('<base target="_blank">'); // a link leaves the dashboard's frame
  });
});

describe("the board's records", () => {
  it("saves a tap, and hands it to the claude.ai board at the next sync", async () => {
    const { db } = fakeDb();
    const prop = { id: "prop-e1", data: { kind: "proposal", title: "Shed", at: 1000 } };
    expect(await meetingDocs.syncDocs(db, send([prop]), CLAUDE)).toMatchObject({ taken: 1, newer_here: [], deleted_here: [] });
    expect((await meetingDocs.syncDocs(db, send([prop]), CLAUDE)).same).toBe(1);
    await meetingDocs.writeDoc(db, "briefs/prop-e1", "set", { ...prop.data, approved: 5 }, MD_EMAIL);
    const r = await meetingDocs.syncDocs(db, send([prop]), CLAUDE);
    expect(r.newer_here).toHaveLength(1);
    expect(r.newer_here[0]).toMatchObject({ path: "briefs/prop-e1", data: { approved: 5, title: "Shed" } });
    // written there as given: in step again, and a later change there is taken
    expect((await meetingDocs.syncDocs(db, send([{ id: "prop-e1", data: r.newer_here[0].data }]), CLAUDE)).same).toBe(1);
    const later = { id: "prop-e1", data: { ...r.newer_here[0].data, at: Date.now() + 60_000, status: "done" } };
    expect((await meetingDocs.syncDocs(db, send([later]), CLAUDE)).taken).toBe(1);
    expect((await meetingDocs.listDocs(db, "briefs"))[0].data).toMatchObject({ status: "done", approved: 5 });
  });
  it("Reopen stays reopened: the delete is passed on, and a later close there wins (handover test 2)", async () => {
    const { db, rows } = fakeDb();
    const closed = { id: "shed-civil", data: { k: "shed civil", title: "Shed", at: 1000, last: 900 } };
    await meetingDocs.syncDocs(db, send([], [closed]), CLAUDE);
    await meetingDocs.writeDoc(db, "closed/shed-civil", "delete", null, MD_EMAIL);
    expect(await meetingDocs.listDocs(db, "closed")).toEqual([]);
    expect((await meetingDocs.syncDocs(db, send([], [closed]), CLAUDE)).deleted_here).toEqual(["closed/shed-civil"]);
    expect(await meetingDocs.listDocs(db, "closed")).toEqual([]);
    // deleted there too: the mark goes
    await meetingDocs.syncDocs(db, send([], []), CLAUDE);
    expect(rows).toEqual([]);
    // closed again there, later
    const again = { id: "shed-civil", data: { ...closed.data, at: Date.now() + 60_000 } };
    await meetingDocs.writeDoc(db, "closed/shed-civil", "delete", null, MD_EMAIL);
    expect((await meetingDocs.syncDocs(db, send([], [again]), CLAUDE)).taken).toBe(1);
    expect(await meetingDocs.listDocs(db, "closed")).toHaveLength(1);
  });
  it("drops what was removed there, keeps what was made here", async () => {
    const { db } = fakeDb();
    await meetingDocs.syncDocs(db, send([{ id: "note-1", data: { kind: "note", at: 1 } }]), CLAUDE);
    await meetingDocs.writeDoc(db, "briefs/saved-e9", "set", { kind: "saved", list: ["Booked"] }, MD_EMAIL);
    const r = await meetingDocs.syncDocs(db, send([]), CLAUDE);
    expect(r.removed).toBe(1);
    expect(r.newer_here.map((x) => x.path)).toEqual(["briefs/saved-e9"]);
    await expect(meetingDocs.writeDoc(db, "other/x", "set", {}, MD_EMAIL)).rejects.toThrow("Not a Meeting Board record.");
  });
});

describe("the Legal desk's records, on the same store", () => {
  it("still never removes anything: a document no longer sent comes back as newer here", async () => {
    const L = await import("../../lib/legal/docs.ts");
    const { db, rows } = fakeDb();
    const card = { id: "c1", data: { title: "Reply", updatedAt: 10 } };
    expect(await L.syncDocs(db, [{ collection: "cards", docs: [card] }], CLAUDE)).toMatchObject({ taken: 1, same: 0, newer_here: [] });
    expect((await L.syncDocs(db, [{ collection: "cards", docs: [card] }], CLAUDE)).same).toBe(1);
    const r = await L.syncDocs(db, [{ collection: "cards", docs: [] }], CLAUDE);
    expect(r).toMatchObject({ removed: 0, deleted_here: [] });
    expect(r.newer_here.map((x) => x.path)).toEqual(["cards/c1"]);
    await L.writeDoc(db, "cards/c1", "delete", null, "web");
    expect(rows).toEqual([]);
  });
});

describe("the board's calendar", () => {
  const add = { calendarId: MD_EMAIL, summary: "Reminder: call", startTime: "2026-12-23T11:00:00", endTime: "2026-12-23T11:15:00" };
  it("books in India time, with guests told and a Meet link only when asked (handover test 4)", () => {
    const m = insertParams({ ...add, attendees: [{ email: "a@example.com" }], notificationLevel: "ALL", addGoogleMeetUrl: true }, "rq");
    expect(m).toMatchObject({ sendUpdates: "all", conferenceDataVersion: 1, requestBody: { start: { dateTime: "2026-12-23T11:00:00", timeZone: "Asia/Kolkata" }, attendees: [{ email: "a@example.com" }] } });
    const r = insertParams({ ...add, overrideReminders: [{ method: "popup", minutes: 10 }] }, "rq");
    expect(r).toMatchObject({ sendUpdates: "none", conferenceDataVersion: 0, requestBody: { reminders: { useDefault: false } } });
    expect(r.requestBody?.attendees).toBeUndefined();
    expect(r.requestBody?.conferenceData).toBeUndefined();
  });
  it("changes only what the board sent", () => {
    expect(patchParams({ calendarId: MD_EMAIL, eventId: "e1", summary: "New", notificationLevel: "NONE" })).toEqual({ calendarId: MD_EMAIL, eventId: "e1", sendUpdates: "none", requestBody: { summary: "New" } });
  });
  it("gives an event the field names the board reads", () => {
    const e = toBoardEvent({ id: "e1", summary: "Shed", start: { dateTime: "x" }, hangoutLink: "https://meet.google.com/abc", organizer: { email: "o@example.com", self: true }, attendees: [{ email: "a@example.com", displayName: "A" }], attachments: [{ title: "Notes by Gemini", fileUrl: "https://docs.google.com/x" }] });
    expect(e).toMatchObject({ conferenceUrl: "https://meet.google.com/abc", organizer: { email: "o@example.com", self: true }, attendees: [{ email: "a@example.com", displayName: "A" }], attachments: [{ title: "Notes by Gemini", fileUrl: "https://docs.google.com/x" }] });
  });
  it("reads the days asked, in India time", async () => {
    const list = vi.fn(async () => ({ data: { items: [{ id: "e1", start: { dateTime: "x" } }] } }));
    const r = await calendarCall("list_events", { calendarId: MD_EMAIL, startTime: "2026-12-08T00:00:00", endTime: "2027-01-13T00:00:00", orderBy: "startTime", pageSize: 250 }, () => ({ events: { list } }) as never);
    expect(list.mock.calls[0]).toMatchObject([{ timeMin: "2026-12-08T00:00:00+05:30", timeMax: "2027-01-13T00:00:00+05:30", singleEvents: true }]);
    expect(r.payload).toMatchObject({ events: [{ id: "e1" }] });
  });
  it("says so when Google does not take a booking, and books nothing elsewhere (handover test 7)", async () => {
    const insert = vi.fn(async () => Promise.reject(Object.assign(new Error("boom"), { code: 500 })));
    const api = () => ({ events: { insert } }) as never;
    vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(calendarCall("create_event", add, api)).rejects.toMatchObject({ code: "upstream_error" });
    insert.mockImplementationOnce(async () => Promise.reject(Object.assign(new Error("unauthorized_client"), { code: 401 })));
    await expect(calendarCall("create_event", add, api)).rejects.toMatchObject({ code: "server_not_connected" });
    // a calendar that is not the MD's or the secretary's is never touched
    insert.mockClear();
    await expect(calendarCall("create_event", { ...add, calendarId: "other@example.com" }, api)).rejects.toBeInstanceOf(CalendarError);
    await expect(calendarCall("delete_event", add, api)).rejects.toMatchObject({ code: "bad_request" });
    expect(insert).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });
});

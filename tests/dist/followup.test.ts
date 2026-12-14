// Phase P1 (guide sections 5, 6, 9): a contact is logged, the stage moves one step, the owner is set, and every write
// is in dist_change with old and new value (acceptance check 4) – on PGlite against the migration as written.
import { beforeEach, describe, expect, it } from "vitest";
import { billDetail, stageCounts } from "../../lib/dist/data.ts";
import { mayFollow, type ContactForm } from "../../lib/dist/followup.ts";
import { dueBills, reminderOn, reminders } from "../../lib/dist/reminder.ts";
import { assignProject, importExtract, logContact, setHod, setOwner } from "../../lib/dist/store.ts";
import { DIST_TABLES } from "../../lib/tables/defs-dist.ts";
import { defaultParams } from "../../lib/tables/params.ts";
import { fetchRows } from "../../lib/tables/query.ts";
import { EXTRACT, freshDb } from "./_db.ts";

let db: Awaited<ReturnType<typeof freshDb>>;
beforeEach(async () => {
  db = await freshDb();
  await db.pg.exec(`INSERT INTO users (id, email, name) VALUES ('u1', 'owner@example.com', 'Owner One'), ('u2', 'other@example.com', NULL)`);
  await importExtract(db, EXTRACT);
}, 60_000);

const form = (over: Partial<ContactForm> = {}): ContactForm => ({ contactPerson: "AE, division office", mode: "visit", note: "File is with the AE", stageTo: "Submitted to client", nextAction: "Meet the EE", nextDate: "2026-12-16", ...over });
const contact = (f: ContactForm, md = false) => logContact(db, { billNo: "B-1", userId: "u1", who: "owner@example.com", md, f });
const changes = () => db.pg.query<{ by: string; key: string; field: string; old_value: string | null; new_value: string | null }>(`SELECT "by", key, field, old_value, new_value FROM dist_change ORDER BY id`).then((r) => r.rows);
const rows = async (name: keyof typeof DIST_TABLES, key: string) => (await fetchRows(DIST_TABLES[name], { ...defaultParams(DIST_TABLES[name], "DIST", key), size: 100 }, db.env)).rows;

describe("logging a contact", () => {
  it("moves the stage one step with the entry, sets the next date, and logs each changed value with old and new", async () => {
    expect(await contact(form())).toBeNull();
    expect(await billDetail(db, "B-1")).toMatchObject({ stage: "Submitted to client", nextDate: "2026-12-16", project: "Project One", cn: 10_00_000, dn: 0, balance: 6_00_00_000 });
    expect(await rows("dist-bill-log", "B-1")).toMatchObject([{ by: "Owner One", mode: "visit", note: "File is with the AE", stageFrom: "Followup Yet To Do", stageTo: "Submitted to client", nextAction: "Meet the EE", nextDate: "2026-12-16" }]);
    expect(await changes()).toEqual([
      { by: "owner@example.com", key: "B-1", field: "followup_log", old_value: null, new_value: "File is with the AE" },
      { by: "owner@example.com", key: "B-1", field: "followup_stage", old_value: "Followup Yet To Do", new_value: "Submitted to client" },
      { by: "owner@example.com", key: "B-1", field: "next_action_date", old_value: null, new_value: "2026-12-16" },
    ]);
    expect((await rows("dist-bill-changes", "B-1")).length).toBe(3);
    expect(await rows("dist-bill-changes", "B-3")).toEqual([]);
  });
  it("DP-A-07: no entry, no move; DP-A-06: not two steps, not backwards – except the MD", async () => {
    expect(await contact(form({ note: "  " }))).toMatch(/DP-A-07/);
    expect(await contact(form({ stageTo: "Verified L1" }))).toMatch(/DP-A-06/);
    expect(await contact(form({ mode: "sms" }))).toBeTruthy();
    expect((await billDetail(db, "B-1"))!.stage).toBe("Followup Yet To Do");
    expect(await changes()).toEqual([]);
    expect(await contact(form({ stageTo: "Sent to Accounts" }), true)).toBeNull();
    expect(await contact(form({ stageTo: "Verified L1" }))).toMatch(/DP-A-06/);
    expect(await contact(form({ stageTo: "Verified L1" }), true)).toBeNull();
  });
  it("a contact with the stage unchanged is logged; an unknown bill is refused", async () => {
    expect(await contact(form({ stageTo: "Followup Yet To Do", nextDate: "" }))).toBeNull();
    expect((await changes()).map((c) => c.field)).toEqual(["followup_log"]);
    expect(await logContact(db, { billNo: "NOPE", userId: "u1", who: "x", md: true, f: form() })).toBe("No such bill.");
  });
  it("only the MD, the bill's owner or its project's HOD may update a bill – and only with the follow-up right", () => {
    const bill = { ownerUserId: "u1", hodUserId: "u2" };
    expect(mayFollow({ id: "u1", md: false, follow: true }, bill)).toBe(true);
    expect(mayFollow({ id: "u2", md: false, follow: true }, bill)).toBe(true);
    expect(mayFollow({ id: "u3", md: false, follow: true }, bill)).toBe(false);
    expect(mayFollow({ id: "u1", md: false, follow: false }, bill)).toBe(false); // accounts and audit change nothing
    expect(mayFollow({ id: "u3", md: true, follow: false }, bill)).toBe(true);
  });
});

describe("owners", () => {
  it("setting, changing and clearing an owner is logged with the old and the new owner; the same owner again logs nothing", async () => {
    expect(await setOwner(db, { billNo: "B-1", ownerUserId: "u1", who: "md@example.com" })).toBeNull();
    expect(await setOwner(db, { billNo: "B-1", ownerUserId: "u1", who: "md@example.com" })).toBeNull();
    expect(await setOwner(db, { billNo: "B-1", ownerUserId: "u2", who: "md@example.com" })).toBeNull();
    expect(await setOwner(db, { billNo: "B-1", ownerUserId: null, who: "md@example.com" })).toBeNull();
    expect(await setOwner(db, { billNo: "NOPE", ownerUserId: "u1", who: "md@example.com" })).toBe("No such bill.");
    expect((await changes()).map((c) => [c.old_value, c.new_value])).toEqual([[null, "u1"], ["u1", "u2"], ["u2", null]]);
    expect((await rows("dist-bill-changes", "B-1")).map((r) => [r.oldValue, r.newValue])).toEqual([["other@example.com", null], ["Owner One", "other@example.com"], [null, "Owner One"]]);
  });
  it("a project's open bills without an owner go to one owner: not the paid bill, not a bill that has one", async () => {
    await setOwner(db, { billNo: "B-3", ownerUserId: "u2", who: "md@example.com" });
    expect(await assignProject(db, { projectId: "P1", ownerUserId: "u1", who: "md@example.com" })).toBe(1); // B-1; B-2 is paid
    expect(await assignProject(db, { projectId: "P2", ownerUserId: "u1", who: "md@example.com" })).toBe(0);
    const owners = await db.pg.query<{ bill_no: string; owner_user_id: string | null }>(`SELECT bill_no, owner_user_id FROM dist_bill ORDER BY bill_no`);
    expect(owners.rows.map((r) => r.owner_user_id)).toEqual(["u1", null, "u2"]);
    expect((await changes()).length).toBe(2);
  });
  it("a project's HOD is set and logged; the HOD may then follow up its bills; the log table names him", async () => {
    expect(await setHod(db, { projectId: "P1", hodUserId: "u1", who: "md@example.com" })).toBeNull();
    expect(await setHod(db, { projectId: "P1", hodUserId: "u1", who: "md@example.com" })).toBeNull();
    expect(await setHod(db, { projectId: "NOPE", hodUserId: "u1", who: "md@example.com" })).toBe("No such project.");
    const bill = (await billDetail(db, "B-1"))!;
    expect(bill).toMatchObject({ hodUserId: "u1", hod: "Owner One", ownerUserId: null });
    expect(mayFollow({ id: "u1", md: false, follow: true }, bill)).toBe(true);
    expect(mayFollow({ id: "u2", md: false, follow: true }, bill)).toBe(false);
    expect(await rows("dist-changes", "dist_project,reminder")).toMatchObject([{ by: "md@example.com", tbl: "dist_project", key: "P1", field: "hod_user_id", oldValue: null, newValue: "Owner One" }]);
    await importExtract(db, EXTRACT); // an import never touches the HOD
    expect((await billDetail(db, "B-1"))!.hodUserId).toBe("u1");
  });
  it("stage counts are of open bills", async () => {
    expect(await stageCounts(db)).toEqual([{ stage: "Followup Yet To Do", bills: 2, os: 8_00_00_000 }]);
  });
});

describe("daily reminder", () => {
  it("is off unless the setting says enabled: true", () => {
    for (const v of [undefined, null, {}, { enabled: "true" }, { enabled: false }, "on"]) expect(reminderOn(v)).toBe(false);
    expect(reminderOn({ enabled: true })).toBe(true);
  });
  it("one mail per owner: bills not started, or with the next date today or past; none for a bill with no owner, a paid bill or a later date", async () => {
    expect(await dueBills(db, "2026-12-14")).toEqual([]); // no owners yet
    await setOwner(db, { billNo: "B-1", ownerUserId: "u1", who: "md" });
    await setOwner(db, { billNo: "B-2", ownerUserId: "u1", who: "md" });
    await setOwner(db, { billNo: "B-3", ownerUserId: "u2", who: "md" });
    await contact(form()); // B-1: started, next date 16-Dec
    expect((await dueBills(db, "2026-12-14")).map((d) => d.billNo)).toEqual(["B-3"]);
    const due = await dueBills(db, "2026-12-16");
    expect(due.map((d) => d.billNo)).toEqual(["B-1", "B-3"]);
    const mails = reminders(due, "2026-12-16");
    expect(mails.map((m) => [m.to, m.bills])).toEqual([["owner@example.com", 1], ["other@example.com", 1]]);
    expect(mails[0].subject).toBe("Project bills to follow up today – 16-Dec-26 (1 bill)");
    expect(mails[0].body).toContain("Dear Owner One,");
    expect(mails[0].body).toContain("- B-1 · Project One · balance ₹6 Cr · Submitted to client · next date 16-Dec-26 · 1353 days open");
    expect(mails[1].body).toContain("Dear other@example.com,");
    expect(mails[1].body).toContain("Followup Yet To Do · no next date");
  });
});

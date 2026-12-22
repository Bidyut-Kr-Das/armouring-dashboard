import { describe, expect, it } from "vitest";
import { canReadTable, isPageKey, pageKeyOf, rolePages } from "../../lib/access/pages.ts";
import { ROLE_KEYS } from "../../lib/access/roles.ts";
import { cardRow, notesText, subjectRow } from "../../lib/legal/import.ts";
import { infoLines, infoText, isDay, mayApprove, mayEdit, needsApproval, reminderDay, reminderLink } from "../../lib/legal/rules.ts";
import { TABLES } from "../../lib/tables/defs.ts";

const W = { "/legal": "write" } as const, R = { "/legal": "read" } as const;

describe("who may open Legal", () => {
  it("only the admin and the Legal role start with it (user, 22-Dec-26)", () => {
    expect(isPageKey("/legal")).toBe(true);
    for (const r of ROLE_KEYS) expect(rolePages(r)["/legal"], r).toBe(r === "admin" || r === "legal" ? "write" : undefined);
    expect(rolePages("legal")).toEqual(W);
  });
  it("its pages and tables are checked as Legal", () => {
    expect([pageKeyOf("/legal"), pageKeyOf("/legal/cards")]).toEqual(["/legal", "/legal"]);
    for (const t of Object.keys(TABLES).filter((k) => k.startsWith("legal-"))) {
      expect(canReadTable({ role: "director", pages: {} }, t)).toBe(false);
      expect(canReadTable({ role: "admin", pages: { "/hr": "write" } }, t)).toBe(false);
      expect(canReadTable({ role: "user", pages: R }, t)).toBe(true);
    }
  });
  it("only a director or the admin given Legal with change rights approves; a developer never", () => {
    expect(mayApprove({ role: "director", pages: W })).toBe(true);
    expect(mayApprove({ role: "admin", pages: W })).toBe(true);
    for (const u of [null, { role: "director", pages: R }, { role: "user", pages: W }, { role: "developer", pages: {} }]) expect(mayApprove(u)).toBe(false);
    expect([mayEdit({ role: "user", pages: W }), mayEdit({ role: "user", pages: R })]).toEqual([true, false]);
  });
});

describe("cards", () => {
  it("needs approval while open", () => {
    expect(needsApproval({ suggested: true, status: "To do" })).toBe(true);
    expect(needsApproval({ suggested: false, status: "Waiting for approval" })).toBe(true);
    expect(needsApproval({ suggested: true, status: "Done" })).toBe(false);
    expect(needsApproval({ suggested: true, status: "To do", dropped: true })).toBe(false);
  });
  it("reads the info lines and writes them back", () => {
    const l = infoLines(" Order copy | Name A \n\nFee\nFee\n| nobody");
    expect(l).toEqual([{ what: "Order copy", fromWhom: "Name A" }, { what: "Fee", fromWhom: null }]);
    expect(infoLines(infoText(l))).toEqual(l);
  });
  it("knows a real day", () => expect(["2026-02-28", "2026-02-30", "28-02-2026", ""].map(isDay)).toEqual([true, false, false, false]));
});

describe("reminder", () => {
  it("rings the day before the deadline, else tomorrow", () => {
    expect(reminderDay("2027-01-10", "2027-01-01")).toBe("2027-01-09");
    for (const d of [null, "2027-01-02", "2027-01-01", "2026-12-01"]) expect(reminderDay(d, "2027-01-01")).toBe("2027-01-02");
  });
  it("fills Google Calendar's new-event page, on India time", () => {
    const q = new URL(reminderLink("Party A & B", "2027-01-10", "https://app.test/legal", "2027-01-01")).searchParams;
    expect([q.get("text"), q.get("dates"), q.get("ctz"), q.get("details")]).toEqual(["Reminder: Legal – Party A & B", "20270109T103000/20270109T104500", "Asia/Kolkata", "https://app.test/legal"]);
  });
});

describe("import", () => {
  it("maps a subject and a card; a card closed without proof comes in open", () => {
    expect(subjectRow({ id: "a", name: "Party A", stay: "None", nextDate: "", nextUnknown: true, order: 6.5, sections: [{ h: "Head", points: ["one", "two"] }] })).toMatchObject({ extId: "a", protection: "None", nextUnknown: true, sort: 65, notes: "Head\n- one\n- two" });
    expect(cardRow({ id: "c", title: "T", status: "Done", due: "2027-01-10" })).toMatchObject({ status: "To do", due: new Date("2027-01-10T00:00:00Z") });
    expect(cardRow({ id: "c", title: "T", status: "Done", proof: "Order" }).status).toBe("Done");
    expect(notesText(undefined)).toBeNull();
  });
});

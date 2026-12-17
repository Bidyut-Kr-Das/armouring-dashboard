import { describe, expect, it } from "vitest";
import { canReadTable, pageKeyOf, rolePages } from "../../lib/access/pages.ts";
import { parseDocuments, parseMailLog, parseRules, reviewCounts } from "../../lib/emails-review/rows.ts";

const RULES = parseRules([["Mail Type", "Remind after (days)", "Escalate after (days)"], ["Wire enquiry", "2", "3"], ["Banking", "0", "0"], []]);
const HEAD = ["ID", "Date", "From", "Subject", "Mail Type", "Forwarded To", "Status", "Days Open", "Flag"];
const log = (...rows: unknown[][]) => parseMailLog([HEAD, ...rows], RULES, "2026-12-17");

describe("emails review: the mail log", () => {
  it("works out days open and due from the mail date, not from the sheet's cells", () => {
    const [a, b, c, d] = log(
      ["N-1", "17-Dec-26", "a@x.in", "New", "Wire enquiry", "", "Pending Reply", "0", ""],
      ["N-2", "15-Dec-26", "a@x.in", "Two days", "Wire enquiry", "sales@uicwires.com", "Pending Reply", "0", ""],
      ["N-3", 46370, "a@x.in", "Serial day", "Wire enquiry", "", "Pending Reply", "0", ""],
      ["N-4", "01-Dec-26", "a@x.in", "Finished", "Wire enquiry", "", "Done", "9", "ESCALATE"],
    );
    expect([a.daysOpen, a.due]).toEqual([0, "In time"]);
    expect([b.daysOpen, b.due, b.forwardedTo]).toEqual([2, "Reminder due", "sales@uicwires.com"]);
    expect([c.date, c.daysOpen, c.due]).toEqual(["2026-12-14", 3, "Escalate"]);
    expect([d.daysOpen, d.due]).toEqual([null, "Closed"]);
  });
  it("uses remind 1, escalate 2 for a type with no rule, and skips rows without an id", () => {
    const rows = log(["N-5", "16-Dec-26", "", "", "Something else", "", "Pending Reply"], ["", "16-Dec-26"]);
    expect(rows.map((r) => r.due)).toEqual(["Reminder due"]);
  });
  it("counts what is open", () => {
    const rows = log(["1", "17-Dec-26", "", "", "Client complaint", "", "Pending Reply"], ["2", "10-Dec-26", "", "", "Client complaint", "", "Pending Reply"], ["3", "17-Dec-26", "", "", "Banking", "", "Done"]);
    expect(reviewCounts(rows, "2026-12-17")).toEqual({ open: 2, escalate: 1, complaints: 2, today: 2 });
  });
});

describe("emails review: documents", () => {
  it("reads the mail date as month first, the way the sheet writes it", () => {
    const rows = parseDocuments([["Mail date", "File name", "Company", "Flow chain"], ["12/8/2026 11:15:01", "a.pdf", "GMD", "FC-1"], [46373.5, "b.pdf", "Laser", ""], ["", "", "", ""]]);
    expect(rows.map((r) => [r.date, r.company, r.chain])).toEqual([["2026-12-08", "GMD", "FC-1"], ["2026-12-17", "Laser", null]]);
  });
});

describe("emails review: access", () => {
  it("is a page of its own that only admins start with", () => {
    expect(pageKeyOf("/emails-review")).toBe("/emails-review");
    expect(rolePages("admin")["/emails-review"]).toBe("write");
    for (const r of ["director", "viewer", "user", "planner"]) expect(rolePages(r)["/emails-review"], r).toBeUndefined();
    expect(canReadTable({ role: "viewer", pages: { "/contacts": "read" } }, "emails-open")).toBe(false);
  });
});

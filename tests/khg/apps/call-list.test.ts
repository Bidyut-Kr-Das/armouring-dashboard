// Vendor call list (Cable mfg unit new): the pure logic of the app – reading the tabs by header, phones, the To call view.
import { describe, expect, it } from "vitest";
import { records } from "../../../lib/khg/live.ts";
import {
  RES, callView, evidenceText, isBad, isCallForward, loggedOf, parseDue, parseLog, parseNotResponding, parseToVerify, refreshedOf, shownPhone, stateLine,
  telHref, tels,
} from "../../../lib/khg/apps/call-list.ts";

const DUE_HEAD = ["Call ID", "RFQ", "Our mail subject", "Company", "Contact person", "Phone", "Mail sent to", "First mail on", "Reminder sent on", "Days since last mail", "Why on list", "Last call result", "Last call on", "Promised / call-back date", "What to say"];
const dueRow = (id: string, rfq: string, co: string, phone: string) => [id, rfq, `Enquiry – ${rfq}`, co, "Mr A", phone, "Sales@Example.com", "01-Dec-2026", "", "5", "No reply", "", "", "", "Please send the quotation"];
const due = (rows: string[][]) => parseDue(records({ tab: "Calls Due", rows: [DUE_HEAD, ...rows] }));

const LOG_HEAD = ["Logged at (IST)", "Call ID", "Company", "RFQ", "Phone called", "Result", "Promised / call-back date", "What the vendor said", "Called by", "Copied to master"];
const log = (rows: string[][]) => parseLog(records({ tab: "Call Log", rows: [LOG_HEAD, ...rows] }));

describe("call list: tabs read by header name", () => {
  it("Calls Due: every field from its header, rows without a Call ID left out, the email as stored", () => {
    const d = due([dueRow("t1", "Spooler", "Alpha", "98300 12345"), ["", "Spooler", "", "No id"]]);
    expect(d).toHaveLength(1);
    expect(d[0]).toMatchObject({ id: "t1", rfq: "Spooler", subj: "Enquiry – Spooler", co: "Alpha", cp: "Mr A", ph: "98300 12345", to: "Sales@Example.com", first: "01-Dec-2026", rem: "", days: "5", why: "No reply", say: "Please send the quotation" });
  });

  it("Calls Due: a column moved in the sheet is still found", () => {
    const head = [...DUE_HEAD].reverse();
    const row = [...dueRow("t1", "Spooler", "Alpha", "98300 12345")].reverse();
    expect(parseDue(records({ tab: "Calls Due", rows: [head, row] }))[0]).toMatchObject({ id: "t1", co: "Alpha", ph: "98300 12345" });
  });

  it("Not Responding: column N is the times count, not a date", () => {
    const head = [...DUE_HEAD.slice(0, 13), "Times not responding", "What to say"];
    const n = parseNotResponding(records({ tab: "Not Responding", rows: [head, ["t9", "EOT cranes", "s", "Beta", "", "033 2222 3333", "b@x.in", "02-Dec-2026", "", "9", "", "Not responding", "10-Dec-2026", "3", ""]] }));
    expect(n).toEqual([{ id: "t9", rfq: "EOT cranes", co: "Beta", cp: "", ph: "033 2222 3333", to: "b@x.in", first: "02-Dec-2026", n: "3", lon: "10-Dec-2026" }]);
  });

  it("To Verify: do-not-call rows first, sheet order kept; a bare evidence link is not shown", () => {
    const head = ["Call ID", "RFQ", "Company", "Email", "Spooler", "Take-up", "Pay-off", "Machine evidence", "Background check", "Why not on call list"];
    const tv = parseToVerify(records({ tab: "To Verify", rows: [head,
      ["a", "Spooler", "One", "o@x.in", "Not stated", "", "", "https://one.example/spooler", "Site checked", "Not verified – check website"],
      ["b", "Spooler", "Two", "", "No", "No", "No", "Sells bearings", "", "Not their item / trader"],
      ["c", "Spooler", "Three", "", "", "", "", "", "", "Trader"],
      ["", "Spooler", "No id", "", "", "", "", "", "", ""],
    ] }));
    expect(tv.map((x) => x.id)).toEqual(["b", "c", "a"]);
    expect(tv.map(isBad)).toEqual([true, true, false]);
    expect(evidenceText(tv[2])).toBe("Site checked");
    expect(evidenceText(tv[0])).toBe("Sells bearings");
  });

  it("Call Log: rows with a Call ID; logged = not yet copied to the master, the latest row wins, blank result = Logged", () => {
    const l = log([
      ["14-Dec-2026 10:00", "t1", "Alpha", "Spooler", "98300 12345", "Not reachable", "", "", "Avirup", ""],
      ["14-Dec-2026 11:00", "t1", "Alpha", "Spooler", "98300 12345", "Will send quote", "16-Dec-2026", "", "Avirup", ""],
      ["13-Dec-2026 11:00", "t2", "Beta", "Spooler", "", "Not interested", "", "", "Avirup", "Yes"],
      ["14-Dec-2026 12:00", "t3", "Gamma", "Spooler", "", "", "", "", "Avirup", ""],
      ["14-Dec-2026 12:30", "", "No id", "", "", "Wrong number", "", "", "", ""],
    ]);
    expect(l).toHaveLength(4);
    expect(loggedOf(l)).toEqual({ t1: "Will send quote", t3: "Logged" });
  });

  it("How to use: the refresh time by its label; the state line as the app writes it", () => {
    expect(refreshedOf([["Last refreshed (IST)", "15-Dec-2026 09:00 · 42 vendors"], ["Other", "x"]])).toBe("15-Dec-2026 09:00 · 42 vendors");
    expect(refreshedOf([["Something else", "x"]])).toBe("");
    expect(refreshedOf([])).toBe("");
    expect(stateLine("15-Dec-2026 09:00 · 42 vendors")).toBe("List refreshed 15-Dec-2026 09:00 IST · it refreshes every day at 9 AM");
    expect(stateLine("")).toBe("");
  });
});

describe("call list: phones", () => {
  it("splits a Phone cell on ; , / and wide gaps; fewer than 6 digits is not a phone", () => {
    expect(tels("98300 12345 / 033-2222 3333; +91 90000 11111")).toEqual(["98300 12345", "033-2222 3333", "+91 90000 11111"]);
    expect(tels("98300 12345   90000 11111")).toEqual(["98300 12345", "90000 11111"]);
    expect(tels("Not found")).toEqual([]);
    expect(tels("ext 123")).toEqual([]);
    expect(tels("")).toEqual([]);
  });

  it("an IndiaMART call-forward number (080… / 079…) is never a phone to call or show", () => {
    for (const p of ["08048123456", "080-4812-3456", "07942531234", "+91 80481 23456", "+91-7942531234", "918048123456"]) {
      expect(isCallForward(p), p).toBe(true);
      expect(tels(p), p).toEqual([]);
    }
    expect(isCallForward("98300 12345")).toBe(false);
    expect(isCallForward("033 2222 3333")).toBe(false);
    expect(tels("08048123456 / 98300 12345")).toEqual(["98300 12345"]);
    expect(shownPhone("08048123456 / 98300 12345")).toBe("98300 12345");
    expect(shownPhone("08048123456")).toBe("");
    expect(shownPhone("98300 12345, office")).toBe("98300 12345, office"); // as stored when nothing is refused
  });

  it("the dial link keeps digits and + only", () => {
    expect(telHref("+91 98300-12345")).toBe("tel:+919830012345");
  });
});

describe("call list: the To call view", () => {
  const d = due([
    dueRow("t1", "Spooler", "Alpha", "98300 12345"),
    dueRow("t2", "Spooler", "Beta", "Not found"),
    dueRow("t3", "EOT cranes", "Gamma", "90000 11111"),
    dueRow("t4", "EOT cranes", "Delta", "08048123456"),
    dueRow("t5", "Spooler", "Epsilon", "91234 56789"),
  ]);
  const logged = { t5: "Will send quote" };
  const nrl = [{ id: "n1", rfq: "EOT cranes", co: "Zeta", cp: "", ph: "", to: "", first: "", n: "3", lon: "" }];

  it("tiles: to call, no phone (a call-forward number alone counts as no phone), called since the last refresh", () => {
    const v = callView(d, logged, nrl, "");
    expect([v.toCall, v.noPhone, v.called]).toEqual([2, 2, 1]);
    expect(v.A.map((x) => x.id)).toEqual(["t1", "t3"]);
    expect(v.B.map((x) => x.id)).toEqual(["t2", "t4"]);
    expect(v.C.map((x) => x.id)).toEqual(["t5"]);
    expect(v.N).toHaveLength(1);
  });

  it("chips: All and one per RFQ in sheet order, counting the vendors still to call", () => {
    expect(callView(d, logged, nrl, "").chips).toEqual([{ key: "", label: "All", count: 4 }, { key: "Spooler", label: "Spooler", count: 2 }, { key: "EOT cranes", label: "EOT cranes", count: 2 }]);
  });

  it("an RFQ chip filters every list but not the tiles or the chip counts", () => {
    const v = callView(d, logged, nrl, "Spooler");
    expect([v.toCall, v.noPhone, v.called]).toEqual([2, 2, 1]);
    expect(v.A.map((x) => x.id)).toEqual(["t1"]);
    expect(v.B.map((x) => x.id)).toEqual(["t2"]);
    expect(v.C.map((x) => x.id)).toEqual(["t5"]);
    expect(v.N).toEqual([]);
    expect(v.chips[0].count).toBe(4);
  });

  it("no data: empty lists, zero tiles, only the All chip", () => {
    const v = callView([], {}, [], "");
    expect(v).toMatchObject({ toCall: 0, noPhone: 0, called: 0, A: [], B: [], C: [], N: [], chips: [{ key: "", label: "All", count: 0 }] });
  });

  it("a Call ID named like an object key is not taken as logged", () => {
    const v = callView(due([dueRow("constructor", "Spooler", "Odd", "98300 12345")]), {}, [], "");
    expect(v.toCall).toBe(1);
  });
});

describe("call list: call results", () => {
  it("the nine results of the app, with their extra input", () => {
    expect(RES.map((r) => r[0])).toEqual(["Will send quote", "Needs details", "Not reachable", "Not responding", "Call back later", "Not interested", "Not their item", "Wrong number", "Quote already sent"]);
    expect(RES.filter((r) => r[2] === "date").map((r) => r[0])).toEqual(["Will send quote", "Call back later"]);
    expect(RES.filter((r) => r[2] === "text").map((r) => r[3])).toEqual(["What do they want to know?", "What do they make instead? (optional)", "When / to which mail?"]);
  });
});

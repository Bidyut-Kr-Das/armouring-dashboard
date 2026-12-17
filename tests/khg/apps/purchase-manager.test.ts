// Purchase manager (lib/khg/apps/purchase-manager.ts) and its writes (lib/khg/links-manager.ts): pure, no sheet.
import { describe, expect, it } from "vitest";
import { cardOf } from "@/lib/khg/apps/capital-goods";
import { RESULT_RUN, assembleMgr, chinaSplit, decisionsOf, markExisting, partiesOf, partyOf, doneLine, missedOf, newVendorRows, newVendorsOf, searchVendorRows, plain, promptsOf, resultStep, resultsFor, runOf, runsOf, waitingOf, type Run } from "@/lib/khg/apps/purchase-manager";
import { cardStatus, mdAnswer, newRequirement, promptCancel, promptRan, resultRow, vendorDecision } from "@/lib/khg/links-manager";
import { STALE } from "@/lib/khg/write";

const H = ["Run at (IST)", "Run", "Step", "What was checked", "Result", "Action taken", "Needs MD", "Link", "MD answer / status"];
const row = (...c: string[]): Run => runOf(Object.fromEntries(H.map((h, i) => [h, c[i] ?? ""])));
const LONG = "x".repeat(120);
const now = new Date("2026-12-17T13:30:00Z");

describe("purchase manager", () => {
  const runs = [
    row("15-Dec-2026 9:30", "Trial 1 (morning)", "\u2699\uFE0F n8n · 1. New vendor mails", "All RFQ mails", "37 mailed", "Counts updated", "No", "", "TRIAL – nothing sent"),
    row("16-Dec-2026 9:30", "Run 1 (morning)", "\u{1F9E0} Claude · 5. Vendor questions", "Open questions", "13 found", "Drafts ready", "Yes", "", ""),
    row("16-Dec-2026 9:30", "Run 1 (morning)", "\u{1F916} Prompt for any AI – Crane makers China", "Gaps", "best run in: ChatGPT agent mode", LONG, "No", "", ""),
    row("16-Dec-2026 15:00", "Run 2", "\u{1F916} Prompt for any AI – Contacts", "Gaps", "", LONG, "No", "", "MD ran it in Gemini · 16-Dec – verdict: \u2705 good – result: 12 new, 9 with email"),
    row("16-Dec-2026 15:00", "Run 2", "\u{1F916} Prompt for any AI – Old one", "Gaps", "", LONG, "No", "", "MD not running this · cancelled"),
    row("16-Dec-2026 15:00", "Run 2", "\u2757 Missed: EOT crane quotes", "Self-check", "3 quotes not in Compare", "Entered", "No", "", ""),
    row("16-Dec-2026 15:00", "Run 2", "\u{1F9E0} Claude · 13. Draft", "x", "y", "z", "Yes", "", "MD: YES – go ahead · 16-Dec"),
  ];
  it("drops emoji from sheet text", () => {
    expect(plain("\u{1F916} Prompt \u2699\uFE0F n8n")).toBe("Prompt n8n");
  });
  it("waiting = needs the MD, not answered, not a trial / n8n check / prompt", () => {
    expect(waitingOf(runs).map((r) => r.step)).toEqual(["\u{1F9E0} Claude · 5. Vendor questions"]);
  });
  it("missed = the manager's own misses not yet fixed", () => {
    expect(missedOf(runs)).toHaveLength(1);
  });
  it("prompts: open first, then done, then cancelled; done line and counts", () => {
    const p = promptsOf(runs);
    expect(p.map((x) => [x.title, x.state])).toEqual([
      ["Crane makers China", 0],
      ["Contacts", 1],
      ["Old one", 2],
    ]);
    expect(p[0].best).toBe("ChatGPT agent mode");
    expect(p[1].counts).toEqual(["12", "9"]);
    expect(doneLine(p[1])).toBe("Done – nothing more needed");
  });
  it("runs newest first, trial marked", () => {
    const r = runsOf(runs);
    expect(r.map((x) => x.run)).toEqual(["Run 2", "Run 1 (morning)", "Trial 1 (morning)"]);
    expect(r[2].trial).toBe(true);
  });
  it("card aliases", () => {
    expect(cardOf("EOT Cranes")).toBe("EOT Cranes (CCV building)");
    expect(cardOf("Geared Motor 15 HP")).toBe("Geared Motor 15 HP");
    expect(cardOf("Nothing")).toBe("");
  });
  it("new vendors of the last 14 days, by day and tab", () => {
    const d = newVendorsOf({ "EOT Cranes": [["Company", "City", "State", "Added on", "Added by"], ["A Cranes", "Wuxi", "China", "15-Dec-2026", "Claude"], ["B Cranes", "Pune", "Maharashtra", "01-Nov-2026", "ChatGPT"]] }, now);
    expect(d).toHaveLength(1);
    expect(d[0].tabs[0].rows.map((x) => [x.n, x.cn])).toEqual([["A Cranes", "China"]]);
  });
  it("China split counts makers per item", () => {
    const cable = [["S", "Company", "City", "State", "Machines", "Phone", "Email", "W", "Src", "Spooler", "Take-up", "Pay-off"], ["1", "Wuxi Co", "Wuxi", "Jiangsu", "Caterpillar haul-off", "", "a@w.cn", "", "", "Yes", "No", "No"], ["2", "Kol Co", "Kolkata", "West Bengal", "Caterpillar", "", "", "", "", "Yes", "", ""]];
    const log = [{ "Mail type": "RFQ – China: Caterpillar / Portal / Spooler", "Sent to": "a@w.cn", Company: "Wuxi Co", "Reply status": "Replied 14-Dec" }];
    const s = chinaSplit(cable, log)!;
    expect([s.total, s.mailed, s.replied]).toEqual([1, 1, 1]);
    expect(s.cat).toEqual([1, 1, 1, 1]);
    expect(s.spo).toEqual([1, 1, 1, 1]);
    expect(s.por).toEqual([0, 0, 0, 0]);
  });
  it("assembles closed cards and expected price by card (aliases too)", () => {
    const m = assembleMgr({ runs: [], ours: [], nr: [], misses: [], closed: [{ "Card (item / RFQ name)": "Geared Motor 25 HP", "Status (Closed / Open)": "Closed", "Changed at (IST)": "16-Dec" }], exp: [{ "RFQ (card name)": "EOT Cranes", "Expected price (manager's estimate, ex-GST)": "Rs 10 L" }], vendorTabs: {}, nrTabs: { T: [["Company"], ["A"], [""]] }, log: [], now });
    expect(m.closed["Geared Motor 25 HP"].s).toBe("Closed");
    expect(m.exp["EOT Cranes (CCV building)"].price).toBe("Rs 10 L");
    expect(m.nrCounts.T).toBe(1);
  });
  it("website results are found by title", () => {
    const r = [row("17-Dec-2026 19:00", RESULT_RUN, resultStep("Contacts"), "", "", "answer")];
    expect(resultsFor(r, "Contacts")).toHaveLength(1);
  });
});

describe("purchase manager writes", () => {
  const key = { at: "16-Dec-2026 9:30", run: "Run 1 (morning)", step: "5. Vendor questions" };
  it("MD answer: yes / no / own text, keyed by time + run + step, stale-checked", () => {
    const ops = mdAnswer({ key, kind: "yes", text: "ok", shown: "", now }) as Exclude<ReturnType<typeof mdAnswer>, string>;
    const op = ops[0];
    expect(op.kind).toBe("set");
    if (op.kind !== "set") return;
    expect(op.key).toEqual({ header: "Run at (IST)", value: key.at });
    expect(op.and).toEqual({ Run: key.run, Step: key.step });
    expect(op.set["MD answer / status"]).toMatch(/^MD: YES – go ahead – note: ok · 17-Dec-2026 19:00 \(app\)$/);
    expect(op.expect).toEqual({ "MD answer / status": "" });
    expect(mdAnswer({ key, kind: "save", text: " ", shown: "", now })).toBe("Type your answer first, then tap Save.");
  });
  it("prompt ran / cancelled / undo", () => {
    expect(promptRan({ key, ai: "Gemini", shown: "", now })[0]).toMatchObject({ set: { "MD answer / status": expect.stringMatching(/^MD ran it in Gemini/) } });
    const r = [row(key.at, key.run, key.step, "", "", "", "", "", "")];
    expect(promptCancel({ key, undo: false, runs: r, now })).toHaveLength(1);
    const c = [row(key.at, key.run, key.step, "", "", "", "", "", "MD not running this"), row("x", "y", key.step, "", "", "", "", "", "MD not running this")];
    expect(promptCancel({ key, undo: true, runs: c, now })).toHaveLength(2);
  });
  it("new requirement: item and site needed, no duplicate", () => {
    expect(newRequirement({ item: "", spec: "", qty: "", site: "Kharagpur", by: "", have: [], now })).toBe("Please fill Item and Delivery site.");
    expect(newRequirement({ item: "HV lab", spec: "", qty: "", site: "Kharagpur", by: "", have: ["hv lab"], now })).toBe("This item is already saved.");
    expect(newRequirement({ item: "Drum lifter", spec: "", qty: "1", site: "Kharagpur", by: "", have: [], now })).toHaveLength(1);
  });
  it("close / reopen a card", () => {
    expect(cardStatus({ card: "X", close: true, shown: "", have: false, user: "md", now })).toMatchObject([{ kind: "append" }]);
    expect(cardStatus({ card: "X", close: false, shown: "Closed", have: true, user: "md", now })).toMatchObject([{ kind: "set", set: { "Status (Closed / Open)": "Open" } }]);
    expect(cardStatus({ card: "X", close: true, shown: "Closed", have: true, user: "md", now })).toEqual([]);
  });
  it("a website search result: one new row, and the prompt row marked run", () => {
    const ops = resultRow({ title: "Contacts", text: "| a |", model: "m", searches: 3, prompt: { key, shown: "" }, now });
    expect(ops.map((o) => o.kind)).toEqual(["append", "set"]);
    expect(ops[0]).toMatchObject({ and: { Run: RESULT_RUN, Step: "Result – Contacts" } });
  });
});

describe("automatic vendor search (backend)", async () => {
  const { mapTabs, nrPrompt, searchQueue, NR_MIN } = await import("@/lib/khg/search-plan");
  const { emptyData } = await import("@/lib/khg/apps/capital-goods");
  const TABS = ["Geared Motors", "EOT Cranes", "Cable Machinery", "HV Test Lab Vendors"];
  it("maps a text to vendor tabs: named tabs first, else keywords of the item master", () => {
    expect(mapTabs('read tab "EOT Cranes" first', TABS)).toEqual(["EOT Cranes"]);
    expect(mapTabs("15 HP helical geared motor, foot mounted", TABS)).toContain("Geared Motors");
  });
  it("queues thin new requirements and open manager prompts; skips answered, closed, enough vendors", () => {
    const mgr = { ...emptyData("").mgr };
    mgr.nr = [
      { at: "", item: "Drum lifter", spec: "20 T", qty: "1", site: "Kharagpur", by: "", status: "New", note: "", saved: "", tab: "" },
      { at: "", item: "HV lab", spec: "", qty: "", site: "", by: "", status: "Search in progress", note: "", saved: "", tab: "HV Test Lab Vendors" },
      { at: "", item: "Old one", spec: "", qty: "", site: "", by: "", status: "Search done – no enquiry yet", note: "", saved: "", tab: "" },
    ];
    mgr.nrCounts = { "HV Test Lab Vendors": NR_MIN };
    mgr.runs = [row("16-Dec-2026 9:30", "Run 1", "\u{1F916} Prompt for any AI – Crane makers", "", "", 'Search tab "EOT Cranes" ' + LONG, "No", "", "")];
    const q = searchQueue(mgr, TABS);
    expect(q.map((x) => x.title)).toEqual(["Requirement – Drum lifter", "Crane makers"]);
    expect(q[1].tabs).toEqual(["EOT Cranes"]);
    mgr.runs.push(row("17-Dec-2026 10:15", RESULT_RUN, resultStep("Crane makers"), "", "", "x", "No", "", ""));
    expect(searchQueue(mgr, TABS).map((x) => x.title)).toEqual(["Requirement – Drum lifter"]);
    expect(nrPrompt(mgr.nr[0])).toContain("NEW REQUIREMENT: Drum lifter");
  });
});

describe("new vendors table", () => {
  const md = "Vendor tabs: Weighbridge Vendors\n\n| Company | City | State / Country | Maker or Trader | What they make (as stated) | Phone | Email | Website | Source | Added by |\n|---|---|---|---|---|---|---|---|---|---|\n| Tulsi Weigh | Kolkata | West Bengal, India | Maker | Weighbridges | +91 83350 69222 | info@tulsiweigh.com | tulsiweigh.com | https://tulsiweigh.com/profile/ | Claude |\n| Hada | Howrah | West Bengal, India | Maker | Weighbridges | Not found | Not found | Not found | https://x.in/a; https://y.in | Claude |\n\nFound: 2";
  const res = row("17-Dec-2026 21:36", RESULT_RUN, resultStep("Requirement – Power room"), "", "", md, "No", "", "");
  it("reads the result's vendors, waiting for the MD", () => {
    const r = searchVendorRows([res], new Map());
    expect(r.map((x) => [x.company, x.category, x.country, x.added, x.decision, x.website, x.phone])).toEqual([
      ["Tulsi Weigh", "Weighbridge Vendors", "India", "2026-12-17", "Waiting for MD", "https://tulsiweigh.com", "+91 83350 69222"],
      ["Hada", "Weighbridge Vendors", "India", "2026-12-17", "Waiting for MD", "", ""],
    ]);
    expect(r[1].source).toBe("https://x.in/a");
  });
  it("shows the MD's decision", () => {
    const d = decisionsOf([{ Company: "tulsi weigh", "Search (result step)": res.step, "MD decision (Use / Don't use)": "Use", "Decided at (IST)": "17-Dec-2026 22:00", By: "MD (app)" }]);
    expect(searchVendorRows([res], d)[0].decision).toBe("Use");
  });
  it("decision write: append first, then set with a stale check", () => {
    const now = new Date("2026-12-17T16:30:00Z");
    const a = vendorDecision({ company: "Hada", search: res.step, decision: "Don't use", shown: "Waiting for MD", have: false, now }) as { kind: string }[];
    expect(a[0].kind).toBe("append");
    const b = vendorDecision({ company: "Hada", search: res.step, decision: "Use", shown: "Don't use", have: true, now }) as { kind: string; expect: Record<string, string> }[];
    expect(b[0].kind).toBe("set");
    expect(Object.values(b[0].expect)).toEqual(["Don't use"]);
    expect(vendorDecision({ company: "Hada", search: res.step, decision: "Use", shown: "Use", have: false, now })).toBe(STALE);
  });
  it("flat rows of the vendor tabs carry the tab as Category", () => {
    const r = newVendorRows({ "EOT Cranes": [["Company", "City", "State", "Website", "Added on", "Added by"], ["A Cranes", "Wuxi", "China", "a.cn", "15-Dec-2026", "Claude"]] }, now);
    expect(r.map((x) => [x.category, x.company, x.country, x.added, x.decision, x.website])).toEqual([["EOT Cranes", "A Cranes", "China", "2026-12-15", "In vendor sheet", "https://a.cn"]]);
  });
});

describe("existing vendors", () => {
  const p = partiesOf([["ACC_CODE", "ACC_NAME", "NET ORD QTY"], ["CAD07", "ADITYA MOTORS", "2"], ["CTW01", "TULSI WEIGH SOLUTIONS PRIVATE LIMITED", "1"], ["CLP01", "LASER", "1"]]);
  it("matches names without Pvt Ltd, case or punctuation", () => {
    expect(partyOf("Tulsi Weigh Solutions Pvt. Ltd.", p)).toBe("TULSI WEIGH SOLUTIONS PRIVATE LIMITED (CTW01)");
    expect(partyOf("M/s Aditya Motors", p)).toBe("ADITYA MOTORS (CAD07)");
  });
  it("does not match a short or partial word", () => {
    expect(partyOf("Laser Weighing Co", p)).toBe("");
    expect(partyOf("Aditya International", p)).toBe("");
  });
  it("marks the rows", () => {
    const rows = newVendorRows({ T: [["Company", "City", "State", "Added on"], ["Aditya Motors Ltd", "Howrah", "West Bengal", "16-Dec-2026"], ["Hada", "Howrah", "West Bengal", "16-Dec-2026"]] }, now);
    expect(markExisting(rows, p).map((r) => [r.company, r.existing, r.erp])).toEqual([["Aditya Motors Ltd", "Existing vendor", "ADITYA MOTORS (CAD07)"], ["Hada", "New", ""]]);
  });
});

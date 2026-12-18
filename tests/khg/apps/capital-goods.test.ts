// Capital goods purchase app (Cable mfg unit new): the pure logic ported from the claude.ai app – parsing, computed
// fields and filters. No network, no live sheet.
import { describe, expect, it } from "vitest";
import {
  GPTS,
  H,
  ITEMS,
  RFQ,
  SPEC,
  VENDOR_TABS,
  appHref,
  assemble,
  build,
  callList,
  callsDue,
  cls,
  compare,
  dband,
  decOf,
  emptyData,
  filterVendors,
  heat,
  homeStats,
  isStopped,
  itemRows,
  introSent,
  lakh,
  mainLabel,
  mstat,
  needsMd,
  norm,
  pItem,
  parts,
  pendingLists,
  pendingOf,
  ptOf,
  qst,
  regionOf,
  repParts,
  repliedAfter,
  rowsOfItem,
  searchItems,
  stamp,
  stripVirtual,
  toIso,
  unent,
  zmap,
  zone,
  type Pending,
  type RawRead,
  type Rec,
} from "../../../lib/khg/apps/capital-goods.ts";

const T1 = "18c1a2b3c4d5e6f7",
  T2 = "28c1a2b3c4d5e6f7",
  T3 = "38c1a2b3c4d5e6f7";
const mail = (sno: string, company: string, to: string, type: string, thread: string, reply = "", status = "Sent"): Rec => ({
  [H.log.sno]: sno,
  [H.log.sent]: "21-Oct-2026 17:38",
  [H.log.company]: company,
  [H.log.to]: to,
  [H.log.type]: type,
  "Sent from": "purchase3",
  [H.log.status]: status,
  [H.log.thread]: thread,
  [H.log.reply]: reply,
});
const GM = "RFQ – Geared Motor 25 HP";
const LOG: Rec[] = [
  mail("1", "Alpha Gears Pvt Ltd", "sales@alpha.in", GM, T1, "Replied 12-Dec-2026 – Please find our offer &amp; terms"),
  mail("2", "Beta Drives", "Info@Beta.co.in", GM, T2, "Replied 01-Dec-2026 – What is the duty cycle?"),
  mail("3", "Gamma Motors", "x@gamma.com", GM, T3),
  mail("4", "Delta", "d@delta.com", GM, "", "", "Failed"),
  mail("5", "Fix-It Engineers", "fix@it.in", "Intro – Extruder repair", "48c1a2b3c4d5e6f7", "Replied 14-Dec-2026 – ok"),
  mail("6", "Other", "o@o.in", "Some other mail", "58c1a2b3c4d5e6f7"),
];
const OV_LONG = "Item-wise prices (Rs each, ex-GST) – item | qty | rate ; ...";
const OV_REP = "Representative (name – mobile) – from quotations, reply mails, sheet";
const ov = (thread: string, rfq: string, company: string, status: string, more: Rec = {}): Rec => ({ "Gmail thread ID": thread, RFQ: rfq, Company: company, "Our status": status, ...more });
const OV: Rec[] = [
  ov(T1, "Geared Motor 25 HP", "Alpha Gears Pvt Ltd", "Offer received", { "Offer price (Rs, ex-GST)": "1,25,000", "Delivery period": "4 weeks", [OV_LONG]: "Geared motor | 2 | 62,500", [OV_REP]: "Ravi – 98300 12345, 08046040653" }),
  ov(T2, "Geared Motor 25 HP", "Beta Drives", "Query – our reply due"),
  ov("HV1", "HV test set – AC resonant", "Volt Labs", ""),
  ov("X9", "Something else", "Nobody", "Offer received"),
];
const pend = (p: Partial<Pending>): Pending => ({ id: "P01", item: "", vendor: "", rfq: "", status: "Open", note: "", upd: "", subject: "", type: "Our own work", mail: "", wa: "", choice: "", decision: "", suggestion: "", ...p });
const QF: Rec[] = [
  { "Gmail thread ID": T1, "File name": "offer.pdf", "File link": "https://drive.google.com/x", "Received on": "12-Dec-2026" },
  { "Gmail thread ID": T1, "File name": "bad", "File link": "javascript:alert(1)", "Received on": "" },
];

describe("small helpers", () => {
  it("parses item-wise prices, and shows rupees in lakh from Rs 1,00,000", () => {
    expect(parts("Portal pay-off | 2 | 12,50,000 ; Take up | x | 9 L? ; Spooler DIN 500 | 6 | ; | 1 | 5")).toEqual([
      { n: "Portal pay-off", q: 2, r: 1250000, g: "pay" },
      { n: "Take up", q: 1, r: 9, g: "take" },
    ]);
    expect(parts("Caterpillar | 2 | 100 ; DIN spooler | 1 | 200 ; Panel | 1 | 300").map((p) => p.g)).toEqual(["cat", "spool", "oth"]);
    expect(parts(undefined)).toEqual([]);
    expect(lakh(1250000)).toBe("₹12.5 L");
    expect(lakh(100000)).toBe("₹1 L");
    expect(lakh(62500)).toBe("₹62,500");
    expect(lakh(null)).toBe("");
  });
  it("heat: green for the lowest rate, red for the highest, plain green for a single rate, none without a rate", () => {
    expect(heat(10, [10, 20])).toBe("hsl(130 70% 88%)");
    expect(heat(20, [10, 20])).toBe("hsl(0 70% 90%)");
    expect(heat(10, [10, 10])).toBe("hsl(130 55% 88%)");
    expect(heat(null, [10, 20])).toBe("");
    expect(heat(10, undefined)).toBe("");
  });
  it("dates, entities, company key", () => {
    expect(toIso("5-Dec-2026 10:00")).toBe("2026-12-05");
    expect(toIso("soon")).toBe("");
    expect(stamp(new Date("2026-12-15T08:35:00Z"))).toBe("15-Dec-2026 14:05");
    expect(unent("A &amp; B &lt;x&gt; &#39;q&#39; &#x41; &bogus;")).toBe("A & B <x> 'q' A &bogus;");
    expect(norm("Alpha Gears (India) Pvt. Ltd.")).toBe("alphagears");
  });
  it("never shows an IndiaMART call-forward number (080… / 079…); a real mobile stays", () => {
    expect(stripVirtual("08046040653")).toBe("");
    expect(stripVirtual("+91 98300 12345, 080-4604-0653")).toBe("+91 98300 12345");
    expect(stripVirtual("+91-07942531165 / 9830012345")).toBe("9830012345");
    expect(stripVirtual("+91 79800 12345")).toBe("+91 79800 12345");
    expect(stripVirtual("033 2456 7890 (L)")).toBe("033 2456 7890 (L)");
  });
  it("cuts a contact text at its phone numbers for tel: links", () => {
    expect(repParts("Ravi – 98300 12345 / +91 9000000001 ext 12")).toEqual(["Ravi – ", { tel: "+919830012345", text: "98300 12345" }, " / ", { tel: "+919000000001", text: "+91 9000000001" }, " ext 12"]);
  });
  it("links to the other claude.ai apps go to the dashboard pages", () => {
    expect(appHref("https://claude.ai/artifact/AB7nFeXtb11ZDdi24wXWbx")).toBe("/kgp/khg-unit/call-list");
    expect(appHref("https://claude.ai/artifact/VxJESmQsmSfVMt7qxXSQ3C")).toBe("/kgp/khg-unit/cranes");
    expect(appHref("https://claude.ai/artifact/Unknown1")).toBe("https://claude.ai/artifact/Unknown1");
  });
  it("the source's hard-coded lists are whole", () => {
    expect(Object.keys(RFQ)).toHaveLength(11); // 17-Dec-26 version: + Geared Motor 15 HP, Precast Boundary Wall, PEB Shed (lean-to)
    for (const k of Object.values(RFQ)) expect(SPEC[k], k).toBeTruthy();
    expect(ITEMS).toHaveLength(23);
    expect(GPTS).toHaveLength(6);
    expect(VENDOR_TABS).toContain("Spoolers – DIN 500"); // en dash kept
    expect(new Set(VENDOR_TABS).size).toBe(VENDOR_TABS.length);
  });
});

describe("RFQ vendors (the source's build)", () => {
  const pi = [pend({ id: "P02", type: "Vendor asked us – we must reply", status: "Sent 13-Dec", note: `thread ${T2}` })];
  const V = build(LOG, OV, [], QF);
  it("one vendor per RFQ mail, status from App – RFQ Vendors else from the Mail Log", () => {
    expect(V.map((v) => [v.name, v.st])).toEqual([
      ["Alpha Gears Pvt Ltd", "Offer received"],
      ["Beta Drives", "Query – our reply due"],
      ["Gamma Motors", "Awaiting reply"],
      ["Delta", "Mail failed"],
      ["Volt Labs", "Awaiting reply"], // HV rows come from App – RFQ Vendors alone
    ]);
    expect(V[3].key).toBe("row4");
    expect(V[4].rfq).toBe("HV test set – AC resonant");
  });
  it("offer fields by header name; only https quotation links; the reply decoded; the virtual number left out", () => {
    const a = V[0];
    expect(a.price).toBe("1,25,000");
    expect(a.del).toBe("4 weeks");
    expect(a.parts).toEqual([{ n: "Geared motor", q: 2, r: 62500, g: "oth" }]);
    expect(a.files).toEqual([{ n: "offer.pdf", u: "https://drive.google.com/x", d: "12-Dec-2026" }]);
    expect(a.reply).toBe("Replied 12-Dec-2026 – Please find our offer & terms");
    expect(a.rep).toBe("Ravi – 98300 12345");
    expect(a.to).toBe("sales@alpha.in");
    expect(V[1].to).toBe("Info@Beta.co.in"); // address exactly as stored
  });
  it("a query whose reply went (Pending row Sent, same thread) shows as answered", () => {
    expect(build(LOG, OV, pi, QF)[1].st).toBe("Answered – reply sent");
  });
  it("chips and the Vendors filter", () => {
    expect(qst(V[0])).toEqual(["Quotation received", "qr"]);
    expect(qst(V[1])).toEqual(["Quotation awaited", "qa"]);
    expect(qst(V[2])).toEqual(["No reply", "qn"]);
    expect(qst({ st: "Regret" })).toEqual(["Not quoting", "qx"]);
    expect([cls("PO placed"), cls("Shortlisted"), cls("Query – our reply due"), cls("Mail failed"), cls("Regret")]).toEqual(["po", "offer", "due", "fail", ""]);
    expect(filterVendors(V, "", "", "").map((v) => v.name)).toEqual(["Alpha Gears Pvt Ltd", "Beta Drives", "Delta", "Gamma Motors", "Volt Labs"]);
    expect(filterVendors(V, "", "Geared Motor 25 HP", "_replied").map((v) => v.name)).toEqual(["Alpha Gears Pvt Ltd", "Beta Drives", "Delta"]);
    expect(filterVendors(V, "", "", "_offers")).toHaveLength(1);
    expect(filterVendors(V, " GAMMA.com ", "", "")).toHaveLength(1);
    expect(filterVendors(V, "", "", "Awaiting reply")).toHaveLength(2);
  });
  it("home counts, reminders mailed and KPI totals", () => {
    const P = [
      pend({ id: "P03", type: "No reply from vendor – send reminder", status: "Reminder sent", vendor: "2 vendors", rfq: "Geared Motor 25 HP", note: "Mailed 10-Dec-2026" }),
      pend({ id: "P04", status: "Done" }),
      pend({ id: "P05" }),
    ];
    const h = homeStats(V, P);
    expect(h.g["Geared Motor 25 HP"]).toEqual({ s: 4, r: 2, o: 1, q: 1, ns: 0, qd: 0, qa: 0 });
    expect(h.remd).toEqual({ "Geared Motor 25 HP": { n: 2, d: "10-Dec-2026" } });
    expect(h.tot).toEqual({ o: 1, q: 1 });
    expect(h.open).toBe(2);
    expect(repliedAfter(V, "Geared Motor 25 HP", h.remd["Geared Motor 25 HP"])?.map((v) => v.name)).toEqual(["Alpha Gears Pvt Ltd"]);
    expect(repliedAfter(V, "Spooler DIN 500", undefined)).toBeNull();
    expect(homeStats([{ ...V[0], st: "RFQ not sent yet" }], []).g["Geared Motor 25 HP"]).toMatchObject({ s: 0, ns: 1 });
  });
  it("compare: offers only, lowest first, with the note", () => {
    const more = [...V, { ...V[2], st: "Shortlisted", price: "90,000" }, { ...V[3], st: "Negotiation", price: "" }];
    const c = compare(more, "Geared Motor 25 HP");
    expect(c.L.map((x) => x.p)).toEqual([90000, 125000, null]);
    expect(c.G).toEqual([]);
    expect(c.rng.tot).toEqual([90000, 125000]);
    expect(c.note).toBe("3 offers. All rates are per piece, ex-GST. Green = lowest rate, red = highest, within each column. 1 still need the price filled in from the quotation.");
    const cp = compare([{ ...V[0], rfq: "Caterpillar + Portal", parts: parts("Pay-off | 2 | 500 ; Take-up | 2 | 700") }, { ...V[0], key: "k2", rfq: "Caterpillar + Portal", parts: parts("Pay-off | 2 | 400") }], "Caterpillar + Portal");
    expect(cp.G.map((g) => g[0])).toEqual(["pay", "take"]);
    expect(cp.L[0].v.key).toBe("k2");
    expect(cp.rng.pay).toEqual([400, 500]);
  });
});

describe("Pending", () => {
  const reply = pend({ id: "P01", type: "Vendor asked us – we must reply", vendor: "Premium Power Transmission Pvt. Ltd.", mail: "Dear Sir" });
  const remind = pend({ id: "P02", type: "No reply from vendor – send reminder", rfq: "Spooler DIN 500", mail: "Reminder", status: "Reminder sent" });
  const appr = pend({ id: "P17", item: "Approve crane RFQ: 4 EOT cranes (draft)", note: "https://claude.ai/artifact/VxJESmQsmSfVMt7qxXSQ3C" });
  const own = pend({ id: "P04", item: "Offer comparison – geared motors" });
  const held = pend({ id: "P05", item: "Approve x", decision: "HOLD – MD 14-Dec-2026 10:00" });
  const done = pend({ id: "P06", status: "Done" });
  it("type, name, icon and the rotating colour", () => {
    expect([ptOf(reply), ptOf(remind), ptOf(own)]).toEqual(["reply", "remind", "own"]);
    expect(pItem(reply)).toEqual(["Answer Premium", "", "#d93025"]);
    expect(pItem(remind)).toEqual(["Reminder – Spooler DIN 500", "", "#1a73e8"]);
    expect(pItem(appr)).toEqual(["Approve crane RFQ", "", "#d93025"]); // P17 → colour 1 again (16 colours)
    expect(pItem(own)).toEqual(["Offer comparison", "", "#e37400"]);
  });
  it("decision badge", () => {
    expect(decOf(held)).toBe("On hold");
    expect(decOf(remind)).toBe("Sent");
    expect(decOf(pend({ decision: "SEND – confirmed by MD 14-Dec-2026 10:00 – Mail only" }))).toBe('Approved to send – waiting for your final "send" word');
    expect(decOf(pend({ decision: "REDRAFT WITH MD SUGGESTION – 14-Dec-2026" }))).toBe("Your suggestion given – Claude to redraft");
    expect(decOf(pend({ status: "Dropped", decision: "SEND" }))).toBe("Dropped");
    expect(decOf(own)).toBe("");
  });
  it("the four lists do not overlap and cover every item", () => {
    const all = [reply, remind, appr, own, held, done, pend({ id: "P07", note: "Needs MD input on the price" })];
    const { N, W, D, O } = pendingLists(all);
    expect(N.map((x) => x.id)).toEqual(["P01", "P17", "P07"]);
    expect(W.map((x) => x.id)).toEqual(["P02"]);
    expect(D.map((x) => x.id)).toEqual(["P05", "P06"]);
    expect(O.map((x) => x.id)).toEqual(["P04"]);
    expect(N.length + W.length + D.length + O.length).toBe(all.length);
    expect([mainLabel(reply), mainLabel(appr), mainLabel(all[6]), mainLabel(own)]).toEqual(["Answer", "Approve", "Decide", "Open"]);
    expect(needsMd(held)).toBe(false);
  });
  it("reads a row by header name", () => {
    expect(pendingOf({ ID: "P09", "Pending item": "x", "Draft decision (MD, from app)": "HOLD", "Reminder send choice (MD)": "Mail only" })).toMatchObject({ id: "P09", item: "x", decision: "HOLD", choice: "Mail only", note: "" });
  });
});

describe("vendor tabs", () => {
  const CM = [
    ["S.No", "Company", "City", "State", "Machines made", "Phone", "Email", "Website", "Source", "Spooler", "Take-up", "Pay-off"],
    ["1", "Alpha Gears Pvt Ltd", "Howrah", "West Bengal", "Spoolers", "08046040653, 98300 12345", "sales@alpha.in", "https://alpha.in", "https://www.indiamart.com/alpha", "Yes", "No", "Not stated"],
    ["2", "Wuxi Cable Machinery Co", "Wuxi", "Jiangsu", "Pay-off, take-up", "+86 510 000", "x@wuxi.cn", "", "", "No", "Yes", "Yes"],
    ["3", "", "Pune", "", "", "", "", "", "", "Yes", "", ""],
    ["4", "Fix-It Engineers", "Pune", "Maharashtra", "Extruder repair", "", "fix@it.in", "", "", "", "", ""],
    ["5", "Nowhere Works", "", "", "", "12345", "", "", "", "", "", ""],
  ];
  const rows = itemRows(CM, ["Spooler", "Take-up", "Pay-off"], mstat(LOG), introSent(LOG));
  it("columns by header, the region, the flags, mail and contact status; blank company rows left out", () => {
    expect(rows.map((x) => [x.n, x.z, x.fl, x.ms, x.cs])).toEqual([
      ["Alpha Gears Pvt Ltd", "wb", ["Spooler"], 2, "ph"],
      ["Wuxi Cable Machinery Co", "out", ["Take-up", "Pay-off"], 0, "ph"],
      ["Fix-It Engineers", "in", [], 2, "mail"],
      ["Nowhere Works", "unk", [], 0, "no"],
    ]);
    expect(rows[0].c).toBe("Howrah, West Bengal");
    expect(rows[0].ph).toBe("98300 12345"); // the 080… number is never shown
    expect(zone({ c: "", addr: "", ph: "+91 9", w: "", em: "" })).toBe("in");
  });
  it("an item with a flag shows only its Yes rows; search goes over every tab once", () => {
    const tabs = { "Cable Machinery": rows, "Geared Motors": null };
    expect(rowsOfItem(tabs, { t: "Cable Machinery", f: "Take-up" })?.map((x) => x.n)).toEqual(["Wuxi Cable Machinery Co"]);
    expect(rowsOfItem(tabs, { t: "Cable Machinery" })).toHaveLength(4);
    expect(rowsOfItem(tabs, { t: "Geared Motors" })).toBeNull();
    expect(searchItems(tabs, "WUXI").map(([lab, x]) => [lab, x.n])).toEqual([["Cable and conductor machinery (all)", "Wuxi Cable Machinery Co"]]);
    const zm = zmap(tabs);
    expect(regionOf(zm, "Alpha Gears Private Limited")).toBe("wb");
    expect(regionOf(zm, "Unlisted Co")).toBe("unk");
  });
  it("distance bands", () => {
    expect([dband({ km: "45 km" }), dband({ km: "100" }), dband({ km: "1,250 km" }), dband({ km: "" })]).toEqual(["d50", "d100", "dfar", "dunk"]);
  });
});

describe("call list job and the whole read", () => {
  it("reads the key-value tabs by label, alerts newest first", () => {
    const cl = callList([["Last refreshed (IST)", "15-Dec-2026 09:00 · 12 calls due"]], [["Call list switch (only Deepak ji can change)", "Stopped"], ["Changed on", "14-Dec-2026"], ["Changed by", "Deepak ji (app)"]], [
      { "Time (IST)": "1", Type: "A", Alert: "first" },
      { "Time (IST)": "", Type: "", Alert: "" },
      { "Time (IST)": "2", Type: "B", Alert: "second" },
    ]);
    expect(callsDue(cl.info)).toBe("12");
    expect(isStopped(cl.sw)).toBe(true);
    expect([cl.on, cl.by]).toEqual(["14-Dec-2026", "Deepak ji (app)"]);
    expect(cl.al.map((a) => a.alert)).toEqual(["second", "first"]);
    expect(isStopped("Running")).toBe(false);
  });
  it("assembles the app's data; a tab the sheet does not have is null; nothing is invented when the read fails", () => {
    const raw: RawRead = { at: "15-Dec-2026 14:05", log: LOG, ov: OV, pi: [{ ID: "P01", "Pending item": "Approve crane RFQ", Status: "Open" }, { ID: "", "Pending item": "blank id" }], qf: QF, mc: [{ ID: "G01", Part: "Given by MD", Item: "x", "Ticked (MD)": "Yes" }], site: [{ "Requirement (as shown in app)": "Geared Motor 25 HP", "Plant / site": "Kharagpur" }], alerts: [], vendorTabs: { "Geared Motors": [["Company", "City"], ["Alpha Gears", "Kolkata"]] }, call: null, mgr: emptyData("").mgr };
    const d = assemble(raw);
    expect(d.error).toBe("");
    expect(d.vendors).toHaveLength(5);
    expect(d.vendors[0].z).toBe("wb"); // region from the vendor tabs, by company name
    expect(d.pending.map((p) => p.id)).toEqual(["P01"]);
    expect(d.checklist).toHaveLength(1);
    expect(d.sites).toEqual({ "Geared Motor 25 HP": "Kharagpur" });
    expect(d.intro).toEqual({ n: 1, r: 1 });
    expect(d.tabs["Geared Motors"]).toHaveLength(1);
    expect(d.tabs["EOT Cranes"]).toBeNull();
    expect(d.base["Geared Motors"]).toEqual([{ n: "Alpha Gears", c: "Kolkata", m: "", ph: "", em: "", w: "" }]);
    expect(d.cl).toBeNull();
    const e = emptyData("Not configured: the Google service account is not set on this server.");
    expect([e.vendors, e.pending, e.checklist]).toEqual([[], [], []]);
    expect(e.error).toMatch(/^Not configured/);
  });
});

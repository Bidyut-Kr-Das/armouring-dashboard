// Other makers' buyers (user, 17-Dec-26): the walk through a site, the reading of a document, the job and the two tables.
import { PDFDocument } from "pdf-lib";
import { describe, expect, it, vi } from "vitest";
import type { Maker, Supply } from "../../lib/marketing/makers.ts";
import { findDocuments, partsOf, readDocument, robotsAllow, suppliesStatus, suppliesStep } from "../../lib/marketing/supplies.ts";
import { MARKETING_TABLES as T } from "../../lib/tables/defs-marketing.ts";
import { parseTableParams } from "../../lib/tables/params.ts";
import { fetchFacet } from "../../lib/tables/query.ts";
import { freshDb, tableRows, tableStats } from "./_db.ts";

vi.setConfig({ testTimeout: 60_000 });
const DAY = "2026-12-17", LATER = () => Date.now() + 60_000;
const maker: Maker = { name: "Volt Cables", site: "https://www.volt.example/", country: "India" };
const site: Record<string, string> = {
  "/robots.txt": "User-agent: *\nDisallow: /private/\nAllow: /private/open",
  "/": `<a href="/about">About</a><a href="/our-clients">Our clients</a><a href="/iso-certificate.pdf">ISO certificate</a><a href="/private/clients">Client area</a><a href="https://elsewhere.example/clients">Clients</a>`,
  "/our-clients": `<h1>Our clients</h1><p>Rajesh Power Services Ltd, 120 km of 11 kV cable, 2025</p><p>Nova Utility, 2010</p><a href="/files/performance-certificate-nova.pdf"><img alt="x"></a>`,
};
const fetcher = vi.fn(async (u: string) => { const p = new URL(u).pathname; return p in site ? new Response(site[p], { headers: { "content-type": p.endsWith(".txt") ? "text/plain" : "text/html" } }) : new Response("", { status: 404 }); });
const row = (o: object) => ({ buyer: "X", kind: "Utility", country: "India", product: "11 kV XLPE cable", qty_km: null, order_value: null, year: null, project: null, order_no: null, certificate: false, office: null, designation: null, phone: null, email: null, ...o });
const ai = (rows: object[]) => ({ messages: { create: vi.fn(async () => ({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ supplies: rows }) }] })) } }) as never;

describe("other makers' buyers", () => {
  it("follows robots.txt", () => {
    const r = site["/robots.txt"];
    expect([robotsAllow(r, "https://v.example/a"), robotsAllow(r, "https://v.example/private/x"), robotsAllow(r, "https://v.example/private/open")]).toEqual([true, false, true]);
    expect(robotsAllow("User-agent: *\nDisallow: /\n\nUser-agent: LaserMarketDesk\nDisallow: /x", "https://v.example/a")).toBe(true);
    expect(robotsAllow("User-agent: *\nDisallow: /*.pdf$", "https://v.example/a.pdf")).toBe(false);
  });
  it("finds the supply lists and certificates of the maker's own site only", async () => {
    expect(await findDocuments(maker, fetcher, LATER(), 0)).toEqual(["https://www.volt.example/files/performance-certificate-nova.pdf", "https://www.volt.example/our-clients"]);
    expect(fetcher.mock.calls.some(([u]) => /elsewhere|private/.test(u))).toBe(false);
    await expect(findDocuments(maker, async () => new Response("", { status: 403 }), LATER(), 0)).rejects.toThrow(/403/);
    await expect(findDocuments(maker, async (u) => (u.endsWith("robots.txt") ? new Response("") : new Response("", { status: 302, headers: { location: "http://169.254.169.254/" } })), LATER(), 0)).rejects.toThrow(/another website/);
  });
  it("keeps only what the page names, the buyer's numbers as printed", async () => {
    const url = "https://www.volt.example/our-clients";
    const got = await readDocument(ai([row({ buyer: "Rajesh Power Services Ltd", qty_km: 120, year: 2025, phone: "+91 98300 12345, 0281-2380425, NA", email: "Office: SE@Utility.example" }), row({ buyer: "Invented Utility" }), row({ buyer: "Volt Cables Ltd" })]), maker, url, DAY, undefined, fetcher, LATER());
    expect(got.rows).toHaveLength(1);
    expect(got.rows![0]).toMatchObject({ buyer: "Rajesh Power Services Ltd", buyer_words: "rajesh power", phone: "+91 98300 12345, 0281-2380425", email: "se@utility.example", link: url });
    expect((await readDocument(ai([]), maker, url, DAY, got.hash, fetcher, LATER())).rows).toBeNull(); // unchanged: not read again
  });
  it("sends a PDF's scanned pages as they look", async () => {
    const pdf = await PDFDocument.create();
    for (let i = 0; i < 10; i++) pdf.addPage();
    expect((await partsOf("application/pdf", "https://v.example/a.pdf", await pdf.save())).map((p) => Object.keys(p)[0])).toEqual(["pdf", "pdf"]);
  });
  it("runs by itself and shows each buyer against our enquiries", async () => {
    const db = await freshDb();
    expect(await suppliesStatus(db)).toMatch(/not read any/);
    const client = ai([row({ buyer: "Rajesh Power Services Ltd", kind: "EPC contractor", qty_km: 120, year: 2025 }), row({ buyer: "Nova Utility", year: 2010, qty_km: 3_448_651, order_value: "Rs 34,48,651" })]);
    const run = () => suppliesStep(db, client, DAY, { fetcher, makers: [maker], pause: 0, budgetMs: 20_000 });
    expect(await run()).toMatchObject({ ran: true, read: 1, found: 2, waiting: 0 }); // the certificate is a 404: tried three times, then noted
    expect((await tableRows(db, T["mkt-maker-supplies"], { key: DAY })).find((r) => r.buyer === "Nova Utility")).toMatchObject({ km: null, value: "Rs 34,48,651" });
    expect(await run()).toMatchObject({ ran: true, read: 0, found: 0 }); // nothing due for 30 days
    const rows = async () => (await tableRows(db, T["mkt-maker-buyers"], { key: DAY })).map((r) => [r.buyer, r.position, r.enquiries]);
    expect(await rows()).toEqual([["Rajesh Power Services Ltd", "New lead", 0], ["Nova Utility", "New lead, older supply", 0]]);
    await db.query("INSERT INTO enquiry (docket_no, enquiry_date, party_name, utility) VALUES ('ENQ-1', '2025-10-06', 'RAJESH POWER SERVICES LIMITED', 'OPTCL')");
    expect((await rows()).find((r) => r[0] === "Rajesh Power Services Ltd")).toEqual(["Rajesh Power Services Ltd", "Sends us enquiries", 1]);
    expect(await tableStats(db, T["mkt-maker-buyers"], { key: DAY })).toMatchObject({ Buyers: 2, "Sends us enquiries": 1 });
    // a chosen figure filters the rows and leaves the figures beside it standing; the dropdowns cascade
    const one = { key: DAY, "f.position": "Sends us enquiries" };
    expect(await tableRows(db, T["mkt-maker-buyers"], one)).toHaveLength(1);
    expect(await tableStats(db, T["mkt-maker-buyers"], one)).toMatchObject({ Buyers: 2, "Older supply": 1, "Sends us enquiries": 1, "With phone or email": 0 });
    const def = T["mkt-maker-buyers"], client2 = { $queryRaw: async <R>(q: { text: string; values: unknown[] }) => (await db.query(q.text, q.values)).rows as R };
    const years = (f: string) => fetchFacet(def, "year", parseTableParams(def, new URLSearchParams(`machine=FLOW&key=${DAY}${f}`)), "", 0, { client: client2 as never, since: new Date(0) });
    expect((await years("")).options.filter((o) => o.count).map((o) => o.value).sort()).toEqual(["2010", "2025"]);
    expect((await years("&f.position=Sends+us+enquiries")).options.filter((o) => o.count).map((o) => o.value)).toEqual(["2025"]);
    expect(await tableRows(db, def, { key: DAY, "f.makers": "Volt Cables", "f.year": "2010" })).toHaveLength(1);
    expect(await tableRows(db, T["mkt-competitors"], { key: DAY })).toMatchObject([{ maker: "Volt Cables", buyers: 2, newLeads: 1, ours: 1, contacts: 0, km: 120, year: "2025" }]);
    expect((await tableRows(db, T["mkt-maker-supplies"], { key: DAY })) as unknown as Supply[]).toHaveLength(2);
  });
});

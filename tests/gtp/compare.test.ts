// Compare on the Enquiry desk: the Word file -> rows reader, the comparison with a draft, the reasons' wording, and running,
// storing and reading a comparison (PGlite, the migrations as written). The download is a fake: nothing here reaches
// Smartsheet. Made-up documents and rows only.
import fs from "node:fs";
import JSZip from "jszip";
import { beforeAll, describe, expect, it } from "vitest";
import { BLANK_FORMAT_NOTE, compareGtp, flagWords, labelKey, realGtpRows, sizes, sourceWords, valueKey, type RealRow } from "../../lib/gtp/compare.ts";
import { COMPARE_MIGRATION, compareInfo, runCompare, type GtpUser } from "../../lib/gtp/desk.ts";
import { docxBlocks } from "../../lib/gtp/preview.ts";
import { aiBlocks, looseText } from "../../lib/gtp/read-any.ts";
import { MANUFACTURER } from "../../lib/gtp/auto/draft.ts";
import { TABLES } from "../../lib/tables/defs.ts";
import { GTP_TABLES } from "../../lib/tables/defs-gtp.ts";
import { mayRead } from "../../lib/tables/handlers.ts";
import { defaultParams } from "../../lib/tables/params.ts";
import { fetchFacet, fetchRows } from "../../lib/tables/query.ts";
import type { Db } from "../../lib/tender/sql.ts";
import { freshDb } from "./_db.ts";

const p = (text: string, style = "") => `<w:p>${style && `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>`}<w:r><w:t xml:space="preserve">${text}</w:t></w:r></w:p>`;
const tc = (text: string, tcPr = "") => `<w:tc><w:tcPr>${tcPr}</w:tcPr>${text ? p(text) : "<w:p/>"}</w:tc>`;
const tr = (...cells: string[]) => `<w:tr>${cells.join("")}</w:tr>`;
const tbl = (...rows: string[]) => `<w:tbl>${rows.join("")}</w:tbl>`;
const SPAN2 = `<w:gridSpan w:val="2"/>`;
const START = `<w:vMerge w:val="restart"/>`;
const CONT = `<w:vMerge/>`;
async function docx(body: string): Promise<Uint8Array> {
  const zip = new JSZip();
  zip.file("word/document.xml", `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}<w:sectPr/></w:body></w:document>`);
  return zip.generateAsync({ type: "uint8array" });
}
const rowsOf = async (body: string) => realGtpRows(await docxBlocks(await docx(body)));

// Two products: a blank client format (Offered empty), and a filled one whose Description spans two columns with sub-rows.
const TWO_PRODUCTS =
  p("Guaranteed Technical Particulars") +
  p("Sample wire type A", "Heading1") +
  tbl(
    tr(tc("Description", START), tc("Unit", START), tc("Guaranteed Value", SPAN2)),
    tr(tc("", CONT), tc("", CONT), tc("Required"), tc("Offered")),
    tr(tc("Maker"), tc(""), tc(""), tc("")),
    tr(tc("Standard"), tc(""), tc("IS 0000"), tc("")),
    tr(tc("Weight, "), tc("kg/km"), tc("500"), tc("")),
  ) +
  p("Not a GTP table follows") +
  tbl(tr(tc("Name"), tc("Place")), tr(tc("Someone"), tc("Somewhere"))) +
  p("Sample conductor", "Heading1") +
  tbl(
    tr(tc("Description", SPAN2 + START), tc("Unit", START), tc("Guaranteed Value", SPAN2)),
    tr(tc("", SPAN2 + CONT), tc("", CONT), tc("Required"), tc("Offered")),
    tr(tc("Maker", SPAN2), tc(""), tc(""), tc("Sample Maker Ltd")),
    tr(tc("Area"), tc("nominal"), tc("mm2"), tc("50"), tc("50.0")),
    tr(tc("Reel dimensions, m", START), tc("- Diameter"), tc("mm"), tc(""), tc("640")),
    tr(tc("", CONT), tc("-Width"), tc("mm"), tc(""), tc("")),
  );

describe("a Real GTP Word file as rows", () => {
  it("reads each product's table: two-row merged header, an empty and a filled Offered column, sub-rows under a parent", async () => {
    expect(await rowsOf(TWO_PRODUCTS)).toEqual([
      { product: "Sample wire type A", description: "Maker", unit: "", required: "", offered: "" },
      { product: "Sample wire type A", description: "Standard", unit: "", required: "IS 0000", offered: "" },
      { product: "Sample wire type A", description: "Weight,", unit: "kg/km", required: "500", offered: "" },
      { product: "Sample conductor", description: "Maker", unit: "", required: "", offered: "Sample Maker Ltd" },
      { product: "Sample conductor", description: "Area nominal", unit: "mm2", required: "50", offered: "50.0" },
      { product: "Sample conductor", description: "Reel dimensions, m - Diameter", unit: "mm", required: "", offered: "640" },
      { product: "Sample conductor", description: "Reel dimensions, m -Width", unit: "mm", required: "", offered: "" },
    ]);
  });

  it("takes the table's own title row as the product, a single Guaranteed Value column as the offer, and joins sub-rows of one column", async () => {
    const rows = await rowsOf(
      p("Some paragraph") +
        tbl(
          tr(tc("Item X", `<w:gridSpan w:val="4"/>`)),
          tr(tc("Sl. No."), tc("Particulars"), tc("Unit"), tc("Guaranteed Value")),
          tr(tc("1"), tc("Voltage"), tc("kV"), tc("1.1")),
          tr(tc("Packing", `<w:gridSpan w:val="4"/>`)), // a heading across the table is not a row
          tr(tc("2"), tc("Drum size"), tc(""), tc("")),
          tr(tc(""), tc("- Flange"), tc("mm"), tc("1200")),
          tr(tc(""), tc("– Barrel"), tc("mm"), tc("600")),
        ) +
        tbl(tr(tc("Parameter"), tc("Specified value"), tc("Value offered by bidder")), tr(tc("Colour"), tc("Black"), tc(""))),
    );
    expect(rows).toEqual([
      { product: "Item X", description: "Voltage", unit: "kV", required: "", offered: "1.1" },
      { product: "Item X", description: "Drum size - Flange", unit: "mm", required: "", offered: "1200" },
      { product: "Item X", description: "Drum size – Barrel", unit: "mm", required: "", offered: "600" },
      { product: "Table 2", description: "Colour", unit: "", required: "Black", offered: "" },
    ]);
  });

  it("a title row that holds a header word is the product, not the header", async () => {
    const rows = await rowsOf(tbl(tr(tc("Guaranteed Technical Particulars of Item Y", `<w:gridSpan w:val="3"/>`)), tr(tc("Description"), tc("Required"), tc("Offered")), tr(tc("Voltage"), tc("1.1"), tc(""))));
    expect(rows).toEqual([{ product: "Guaranteed Technical Particulars of Item Y", description: "Voltage", unit: "", required: "1.1", offered: "" }]);
  });

  it("a file without a GTP table gives no rows", async () => {
    expect(await rowsOf(p("Only words") + tbl(tr(tc("A"), tc("B")), tr(tc("1"), tc("2"))))).toEqual([]);
    expect(await rowsOf(tbl(tr(tc("Description"), tc("Remarks")), tr(tc("Maker"), tc("x"))))).toEqual([]); // no value column
  });
});

const real = (product: string, description: string, required = "", offered = "", unit = ""): RealRow => ({ product, description, unit, required, offered });
const DRAFT = {
  items: [
    {
      title: "Party wording 50 sqmm – ERP NAME 50 SQ. MM.", // shares no title with the Real GTP: found by its rows
      flags: ["Not found in Specification Master"],
      values: [
        { particulars: "Maker", value: "Sample Maker Ltd", sourceType: "CONSTANT", sourceRef: "Company name", status: "OK" },
        { particulars: "STANDARD", value: "is 0000", sourceType: "TENDER", sourceRef: "format.docx p.1", status: "OK" },
        { particulars: "Area,", value: "50.0", sourceType: "ERP", sourceRef: "row 7", status: "OK" },
        { particulars: "Weight", unit: "kg/km", value: "502.5", sourceType: "BOM", sourceRef: "MASTER BOM › row 12", status: "FLAGGED", flag: "BOM weight, not cross-checked with geometry (densities not available yet)" },
        { particulars: "Colour", value: "Black", sourceType: "SPEC_MASTER", sourceRef: "row 3", status: "OK" },
        { particulars: "Pull strength", value: "", status: "MISSING", flag: "No matching parameter" },
        { particulars: "Current rating", value: "", status: "MISSING", flag: "Laser current-rating table not available yet" },
        { particulars: "Reel - Diameter", value: "WOODEN", sourceType: "SPEC_MASTER", sourceRef: "row 9", status: "FLAGGED", flag: "Drum type only; size needs overall diameter" },
        { particulars: "Type test", value: "Lab A", sourceType: "TYPE_TEST", sourceRef: "row 2", status: "OK" },
      ],
    },
    { title: "Extra item", flags: [], values: [{ particulars: "Maker", value: "Sample Maker Ltd", status: "OK" }] },
  ],
  skipped: [{ name: "Left out cable 4C", reason: "Duplicate of another row" }],
  notes: ["One scanned file was not read"],
};
const REAL: RealRow[] = [
  real("Stay wire", "Maker"), real("Stay wire", "Proof load", "12.5"),
  real("Left-out cable 4c", "Voltage"),
  real("Earth rod", "Maker"), real("Earth rod", "Standard", "IS 0000"), real("Earth rod", "Area", "50"), real("Earth rod", "Weight,", "500", "", "kg/km"),
  real("Earth rod", "Colour", "Red"), real("Earth rod", "Pull strength", "5.5"), real("Earth rod", "Current rating"), real("Earth rod", "Reel - Diameter"),
  real("Earth rod", "Coil weight", "44"),
];

describe("the comparison", () => {
  const { rows, summary } = compareGtp(REAL, DRAFT);
  const row = (product: string, particulars: string) => rows.find((r) => r.product === product && r.particulars === particulars)!;

  it("gives every row one result, in the Real GTP's order, with the draft's leftovers after them", () => {
    expect(rows.map((r) => `${r.product} | ${r.particulars} | ${r.result}`)).toEqual([
      "Stay wire | Maker | Only in Real", "Stay wire | Proof load | Only in Real",
      "Left-out cable 4c | Voltage | Only in Real",
      "Earth rod | Maker | Blank in Real", "Earth rod | Standard | Match", "Earth rod | Area | Match", "Earth rod | Weight, | Different",
      "Earth rod | Colour | Different", "Earth rod | Pull strength | Blank in AUTO", "Earth rod | Current rating | Blank in AUTO", "Earth rod | Reel - Diameter | Blank in Real",
      "Earth rod | Coil weight | Only in Real", "Earth rod | Type test | Only in AUTO",
      "Extra item | Maker | Only in AUTO",
    ]);
    expect(summary.counts).toEqual({ Match: 2, Different: 2, "Blank in AUTO": 2, "Blank in Real": 2, "Only in Real": 4, "Only in AUTO": 2 });
    expect(summary.rows).toBe(14);
  });

  it("compares numbers as numbers and text as text, and says by how much a number differs", () => {
    expect(row("Earth rod", "Area")).toMatchObject({ required: "50", auto: "50.0", reason: "Same as the Real GTP's required value." }); // 50 = 50.0
    expect(row("Earth rod", "Standard").reason).toBe("Same as the Real GTP's required value."); // case does not count
    expect(row("Earth rod", "Weight,").reason).toBe(
      "AUTO took 502.5 from the Master BOM (MASTER BOM › row 12); the Real GTP requires 500: 2.5 more (0.5 % apart). The weight is the Master BOM's figure; it is not yet cross-checked with the cable's geometry.",
    );
    expect(row("Earth rod", "Colour").reason).toBe("AUTO took Black from the Specification Master (row 3); the Real GTP requires Red.");
  });

  it("uses the Real GTP's offered value when it has one, else the required value", () => {
    const out = compareGtp([real("ERP name 50 sq. mm.", "Area", "50", "52"), real("ERP name 50 sq. mm.", "Maker", "", "Sample Maker Ltd")], { items: [DRAFT.items[0]] }) // paired by title;
    expect(out.rows.slice(0, 2).map((r) => `${r.result}: ${r.reason}`)).toEqual([
      "Different: AUTO took 50.0 from the ERP item list (row 7); the Real GTP offers 52: 2 less (3.8 % apart).",
      "Match: Same as the Real GTP's offered value.",
    ]);
    expect(out.summary.notes).not.toContain(BLANK_FORMAT_NOTE);
  });

  it("gives the reason from what the draft recorded", () => {
    expect(row("Earth rod", "Pull strength").reason).toBe("Laser has no source for this parameter; a required figure is not copied as the offer.");
    expect(row("Earth rod", "Current rating").reason).toBe("Laser's current-rating table is not available yet, so AUTO leaves it blank.");
    expect(row("Earth rod", "Reel - Diameter").reason).toBe("AUTO has only the drum type here, not a size: the size needs the overall diameter. From the Specification Master (row 9).");
    expect(row("Earth rod", "Maker").reason).toBe("The Real GTP gives no value here; AUTO's value is from Laser's own fixed values (Company name).");
    expect(row("Earth rod", "Coil weight").reason).toBe("This row of the Real GTP is not in the AUTO draft.");
    expect(row("Earth rod", "Type test").reason).toBe("This row of the AUTO draft is not in the Real GTP.");
    expect(row("Extra item", "Maker").reason).toBe("The Real GTP has no table for this item.");
  });

  it("a product without a draft item says why: not on the docket, the draft's own reason for leaving it out, or that no item could be matched", () => {
    // "Extra item" of the draft is not paired either, so "not on the docket" would be a guess.
    expect(row("Stay wire", "Proof load")).toMatchObject({ required: "12.5", auto: "", reason: "No AUTO GTP for this product: none of the draft's items could be matched to it." });
    const paired = compareGtp(REAL, { ...DRAFT, items: [DRAFT.items[0]] }).rows.find((r) => r.product === "Stay wire")!;
    expect(paired.reason).toBe("No AUTO GTP for this product: it is not an item on the docket.");
    expect(row("Left-out cable 4c", "Voltage").reason).toBe("No AUTO GTP for this product. The draft left it out: Duplicate of another row.");
  });

  it("sums up: the blank-format line, the draft's own notes, and the reasons with their counts", () => {
    expect(summary.notes).toEqual([BLANK_FORMAT_NOTE, "AUTO's check on Party wording 50 sqmm – ERP NAME 50 SQ. MM.: Not found in Specification Master.", "AUTO's note: One scanned file was not read"]);
    expect(summary.reasons[0]).toEqual({ reason: "No AUTO GTP for this product: none of the draft's items could be matched to it.", count: 2 });
    expect(summary.reasons.every((r) => !r.reason.startsWith("Same as"))).toBe(true); // a match is not a reason
  });

  it("pairs a product with an item by title when one holds the other, and survives a draft of an odd shape", () => {
    const out = compareGtp([real("Extra Item", "Something else", "1")], DRAFT);
    expect(out.rows[0]).toMatchObject({ product: "Extra Item", result: "Only in Real", reason: "This row of the Real GTP is not in the AUTO draft." });
    for (const odd of [null, {}, { items: "x", skipped: 5, notes: {} }, { items: [null, { values: "x" }] }]) {
      expect(compareGtp([real("P", "Maker", "x")], odd).summary.counts["Only in Real"], JSON.stringify(odd)).toBe(1);
    }
    expect(compareGtp([], DRAFT).summary.notes).not.toContain(BLANK_FORMAT_NOTE);
  });
});

describe("the reasons' wording", () => {
  it("every flag the draft writes for a missing value has the reader's wording", () => {
    const draftTs = fs.readFileSync(new URL("../../lib/gtp/auto/draft.ts", import.meta.url), "utf8");
    const written = [...draftTs.slice(draftTs.indexOf("const MISSING_REASON"), draftTs.indexOf("// ---------- quote check")).matchAll(/: "([^"]+)"/g)].map((m) => m[1]);
    expect(written.length).toBeGreaterThan(4);
    for (const flag of [...written, "No matching parameter", "No source in spec, IS or Laser practice: left blank", "No ERP item proposed yet", "Drum type only; size needs overall diameter"]) {
      expect(draftTs, flag).toContain(`"${flag}"`); // still what the draft writes
      expect(flagWords(flag), flag).not.toContain("AUTO's note");
    }
  });

  it("a flag with a changing part is read by its start, and an unknown flag is shown as written", () => {
    expect(flagWords("Report expired on 01-Jan-25")).toBe("The type test report expired on 01-Jan-25.");
    expect(flagWords("From the Specification Master row of another utility (Utility B)")).toBe("The value is from the Specification Master row of another utility (Utility B); check that it applies here.");
    expect(flagWords("Some new flag")).toBe("AUTO's note: Some new flag.");
    expect(flagWords("constructor")).toBe("AUTO's note: constructor.");
    expect(flagWords(undefined)).toBe("");
    expect(sourceWords({ sourceType: "NEW_KIND", sourceRef: "x" })).toBe("NEW_KIND (x)");
    expect(sourceWords({})).toBe("");
  });
});

describe("running, storing and reading a comparison", () => {
  const viewer: GtpUser = { email: "viewer@example.com", role: "viewer" };
  const tech: GtpUser = { email: "tech@example.com", role: "technical" };
  const def = GTP_TABLES["gtp-compare-rows"];
  const MIGRATION = fs.readFileSync(new URL(`../../prisma/migrations/${COMPARE_MIGRATION}/migration.sql`, import.meta.url), "utf8");
  let pg: Awaited<ReturnType<typeof freshDb>>;
  let db: Db;
  let file: Uint8Array;
  const loaded: string[] = [];
  const noPair = async () => ({}); // the AI row pairing is not called in tests
  const noSame = async () => []; // nor the AI value check
  const load = async (id: string) => (loaded.push(id), id === "9009" ? null : id === "9004" ? new Uint8Array([1, 2, 3]) : file);
  const seed = `
    INSERT INTO gtp_docket ("id", "docketNumber", "utility", "updatedAt") VALUES ('d1', 'ENQ-00001-25-26', 'U', now()), ('d2', 'ENQ-00002-25-26', 'U', now());
    INSERT INTO gtp_smartsheet_file VALUES ('9001', 'ENQ-00001-25-26', 'GTP format.docx'), ('9002', 'ENQ-00001-25-26', 'GTP filled.pdf'), ('9003', 'ENQ-00002-25-26', 'GTP other.docx'),
      ('9004', 'ENQ-00001-25-26', 'GTP broken.DOCX'), ('9009', 'ENQ-00001-25-26', 'GTP huge.docx');
    INSERT INTO gtp_auto_run ("id", "recordId", "status", "result", "createdAt") VALUES ('run1', 'd1', 'done', '${JSON.stringify({ items: [{ title: "Sample wire type A", values: [{ particulars: "Standard", value: "IS 0000", sourceType: "TENDER", status: "OK" }, { particulars: "Weight", value: "", status: "MISSING", flag: "No matching parameter" }] }] })}', '2026-12-01');`;
  const page = async (key: string, more = {}) => (await fetchRows(def, { ...defaultParams(def, "FLOW", key), ...more }, pg.env)).rows;

  beforeAll(async () => {
    file = await docx(TWO_PRODUCTS);
    pg = await freshDb();
    db = { query: (text, params) => pg.pg.query(text, params) };
    await pg.pg.exec(seed + `
      CREATE TABLE enquiry (docket_no text, smartsheet_docket_no text); CREATE TABLE sheet_snapshot (sheet_key text, data jsonb);
      INSERT INTO sheet_snapshot VALUES ('PRE_APPROVED_GTP', '{"GTP ATTACHMENT": "https://drive.google.com/open?id=preApprovedFile_00001"}');`);
  }, 120_000);

  it("until the migration is applied both doors say so, and no file is fetched", async () => {
    expect(await compareInfo(db, viewer, "d1")).toMatchObject({ ok: false, status: 503, error: expect.stringContaining(COMPARE_MIGRATION) });
    expect(await runCompare(db, tech, { recordId: "d1", fileId: "9001" }, load, undefined, noPair, noSame)).toMatchObject({ ok: false, status: 503 });
    expect(loaded).toEqual([]);
    await pg.pg.exec(MIGRATION); // the migration as written
  });

  it("running needs the edit.gtp right; reading needs a signed-in user", async () => {
    expect(await runCompare(db, viewer, { recordId: "d1", fileId: "9001" }, load, undefined, noPair, noSame)).toMatchObject({ ok: false, status: 403 });
    expect(await runCompare(db, null, { recordId: "d1", fileId: "9001" }, load, undefined, noPair, noSame)).toMatchObject({ ok: false, status: 401 });
    expect(await compareInfo(db, null, "d1")).toMatchObject({ ok: false, status: 401 });
    expect(await compareInfo(db, { email: "cars@example.com", role: "asset" }, "d1")).toMatchObject({ ok: false, status: 401 });
    expect(await compareInfo(db, viewer, "d1")).toEqual({ ok: true, compare: null });
    expect(loaded).toEqual([]);
  });

  it("refuses a file of another docket, a file type it cannot read, a docket without a draft, a file too large and a broken file", async () => {
    expect(await runCompare(db, tech, { recordId: "d1", fileId: "9003" }, load, undefined, noPair, noSame)).toMatchObject({ ok: false, status: 404 });
    expect(await runCompare(db, tech, { recordId: "d1", fileId: "9001 OR 1=1" }, load, undefined, noPair, noSame)).toMatchObject({ ok: false, status: 400 });
    // A PDF (or any file that is not Word or Excel) goes to the AI reader; when it cannot read, the reader's words are shown.
    const cannot = async () => { throw new Error("No readable text was found in this file."); };
    expect(await runCompare(db, tech, { recordId: "d1", fileId: "9002" }, load, cannot, noPair, noSame)).toMatchObject({ ok: false, status: 422, error: "This file could not be read. No readable text was found in this file." });
    loaded.length = 0;
    expect(await runCompare(db, tech, { recordId: "d2", fileId: "9003" }, load, undefined, noPair, noSame)).toMatchObject({ ok: false, status: 409 });
    expect(loaded).toEqual([]); // none of these was downloaded
    expect(await runCompare(db, tech, { recordId: "d1", fileId: "9009" }, load, undefined, noPair, noSame)).toMatchObject({ ok: false, status: 413 });
    expect(await runCompare(db, tech, { recordId: "d1", fileId: "9004" }, load, undefined, noPair, noSame)).toMatchObject({ ok: false, status: 422 });
    expect((await pg.pg.query(`SELECT count(*)::int AS n FROM gtp_compare`)).rows).toEqual([{ n: 0 }]);
  });

  it("also takes a pre-approved GTP by its exact Drive id, and the parallel docket's Real GTP", async () => {
    const nameOf = async () => "Approved.docx";
    const run = (fileId: string) => runCompare(db, tech, { recordId: "d1", fileId }, load, undefined, noPair, noSame, nameOf);
    expect(await run("preApprovedFile_00001")).toMatchObject({ ok: true, compare: { fileId: "preApprovedFile_00001", fileName: "Approved.docx" } });
    expect(await run("preApprovedFile_0000")).toMatchObject({ ok: false, status: 404 }); // only a part of the id
    expect(await run("9003")).toMatchObject({ ok: false, status: 404 });
    await pg.pg.exec(`INSERT INTO enquiry VALUES ('ENQ-00001-25-26', 'ENQ-00002-25-26')`);
    expect(await run("9003")).toMatchObject({ ok: true, compare: { fileName: "GTP other.docx" } });
    await pg.pg.exec(`DELETE FROM enquiry; DELETE FROM gtp_compare`);
    loaded.length = 0;
  });

  it("stores the comparison with who ran it, and the shared table reads its rows", async () => {
    const made = await runCompare(db, tech, { recordId: "d1", fileId: "9001" }, load, undefined, noPair, noSame);
    expect(made).toMatchObject({ ok: true, compare: { fileId: "9001", fileName: "GTP format.docx", createdBy: "tech@example.com", stale: false } });
    const info = await compareInfo(db, viewer, "d1");
    expect(info.ok && info.compare?.summary.counts).toEqual({ Match: 1, Different: 0, "Blank in AUTO": 1, "Blank in Real": 0, "Only in Real": 5, "Only in AUTO": 0 });
    expect(info.ok && info.compare?.createdAt).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/);

    expect(TABLES["gtp-compare-rows"]).toBe(def);
    for (const [role, may] of [[null, false], ["asset", false], ["viewer", true]] as const) expect(await mayRead(def, async () => role), String(role)).toBe(may);
    const rows = await page("d1");
    // Only the mismatches, in the Real GTP's order; the Real value is the offered one, else the required one.
    expect(rows.map(({ n, ...r }) => (void n, r)).slice(0, 2)).toEqual([
      { product: "Sample wire type A", particulars: "Maker", unit: "", real: "", auto: "", result: "Only in Real", reason: "This row of the Real GTP is not in the AUTO draft." },
      { product: "Sample wire type A", particulars: "Weight,", unit: "kg/km", real: "500", auto: "", result: "Blank in AUTO", reason: "Laser has no source for this parameter; a required figure is not copied as the offer." },
    ]);
    expect(rows).toHaveLength(6);
    expect(rows.map((r) => r.n)).toEqual([...rows.map((r) => r.n)].sort((a, b) => Number(a) - Number(b)));
    expect(def.columns.filter((c) => !c.hidden).map((c) => c.label)).toEqual(["Item", "Particulars", "Unit", "Real GTP value", "AUTO GTP value", "Difference", "Why"]);
    expect(await page("d1", { filters: { result: ["Match"] } })).toEqual([]);
    expect((await page("d1", { text: { reason: "not an item" } })).map((r) => r.product)).toEqual(["Sample conductor", "Sample conductor", "Sample conductor", "Sample conductor"]);
    const facet = await fetchFacet(def, "result", defaultParams(def, "FLOW", "d1"), "", 0, pg.env);
    expect(facet.options.filter((o) => o.count).map((o) => `${o.value}:${o.count}`).sort()).toEqual(["Blank in AUTO:1", "Only in Real:5"]);
    const items = await fetchFacet(def, "product", defaultParams(def, "FLOW", "d1"), "", 0, pg.env); // the window's per-item counts
    expect(items.options.filter((o) => o.count).map((o) => `${o.value}:${o.count}`)).toEqual(["Sample conductor:4", "Sample wire type A:2"]);
    expect((await page("d1", { filters: { product: ["Sample wire type A"] } })).map((r) => r.particulars)).toEqual(["Maker", "Weight,"]);
    for (const key of ["d2", "nobody", ""]) expect(await page(key), key).toEqual([]);
  });

  it("Compare again adds a row and the newest is shown; a newer draft marks the stored comparison as stale", async () => {
    await pg.pg.exec(`INSERT INTO gtp_auto_run ("id", "recordId", "status", "result", "createdAt") VALUES ('run2', 'd1', 'done', '{"items": []}', '2026-12-02')`);
    expect(await compareInfo(db, viewer, "d1")).toMatchObject({ ok: true, compare: { stale: true } });
    await pg.pg.exec(`UPDATE gtp_compare SET "createdAt" = '2026-12-01'`);
    expect(await runCompare(db, tech, { recordId: "d1", fileId: "9001" }, load, undefined, noPair, noSame)).toMatchObject({ ok: true, compare: { stale: false, summary: { counts: { "Only in Real": 7 } } } });
    expect((await pg.pg.query(`SELECT "runId" FROM gtp_compare ORDER BY "createdAt"`)).rows).toEqual([{ runId: "run1" }, { runId: "run2" }]);
    expect((await page("d1")).every((r) => r.result === "Only in Real")).toBe(true);
  });
});

describe("a Real GTP read by the AI (PDF, scan, picture, .doc …)", () => {
  it("its tables become the rows the comparison reads, each value where the AI put it", () => {
    const blocks = aiBlocks({ tables: [{ title: "4C x 50 AB cable", rows: [
      { description: "Rated voltage", unit: "kV", required: "1.1", offered: "1.1" },
      { description: "Conductor material", unit: "", required: "", offered: "Aluminium" },
    ] }, { title: "", rows: [{ description: "Drum length", unit: "m", required: "500", offered: "" }] }] });
    expect(realGtpRows(blocks)).toEqual([
      { product: "4C x 50 AB cable", description: "Rated voltage", unit: "kV", required: "1.1", offered: "1.1" },
      { product: "4C x 50 AB cable", description: "Conductor material", unit: "", required: "", offered: "Aluminium" },
      { product: "Table 2", description: "Drum length", unit: "m", required: "500", offered: "" },
    ]);
  });

  it("an old .doc gives its text, as single bytes or as UTF-16", async () => {
    const latin = Buffer.concat([Buffer.from([0, 1, 2]), Buffer.from("Rated voltage 1.1 kV", "latin1"), Buffer.from([0, 0])]);
    expect(await looseText("GTP.doc", latin)).toContain("Rated voltage 1.1 kV");
    const wide = Buffer.concat([Buffer.from([0, 1]), Buffer.from("Conductor material Aluminium", "utf16le")]);
    expect(await looseText("GTP.doc", wide)).toContain("Conductor material Aluminium");
  });
});

describe("rows and products worded differently on the two sides (user, 15-Dec-26)", () => {
  const draft = { items: [{ title: "4 CORE X 50 SQ MM + 1 CORE X 16 SQ MM + 1 CORE X 50 SQ MM (AB CABLES) (BARE)", values: [
    { particulars: "Name of manufacturer", value: "Laser Power & Infra Limited", status: "OK" },
    { particulars: "Applicable standard", value: "IS 14255", status: "OK" },
  ] }, { title: "Another cable 2C x 10", values: [] }] };
  const real: RealRow[] = [
    { product: "4C× 50 mm² (P) + 1C× 50 mm² (M) + 1CX 16 mm² (Street Light)", description: "Manufacturer", unit: "", required: "", offered: "Laser Power & Infra Limited" },
    { product: "4C× 50 mm² (P) + 1C× 50 mm² (M) + 1CX 16 mm² (Street Light)", description: "Reference Standard", unit: "", required: "", offered: "IS 14255" },
  ];

  it("a cable's cores × sizes read the same however written", () => {
    expect(sizes(real[0].product)).toBe(sizes(draft.items[0].title));
    expect(sizes(real[0].product)).toBe("1x16 1x50 4x50");
    expect(sizes("Name of manufacturer")).toBe("");
  });

  it("the product pairs by its sizes, and rows pair by the AI's label pairs", () => {
    const aliases = { [labelKey("Manufacturer")]: labelKey("Name of manufacturer"), [labelKey("Reference Standard")]: labelKey("Applicable standard") };
    const { rows, summary } = compareGtp(real, draft, aliases);
    expect(rows.map((r) => [r.particulars, r.auto, r.result])).toEqual([["Manufacturer", "Laser Power & Infra Limited", "Match"], ["Reference Standard", "IS 14255", "Match"]]);
    expect(summary.counts.Match).toBe(2);
    // Without the pairs the product still pairs, but its rows do not.
    expect(compareGtp(real, draft).rows.map((r) => r.result)).toEqual(["Only in Real", "Only in Real", "Only in AUTO", "Only in AUTO"]);
  });
});

describe("the manufacturer (user, 15-Dec-26)", () => {
  it("AUTO gives Laser's name and works as its own GTPs do, so the Real GTP's same text is a match and is not shown", () => {
    const real: RealRow[] = [{ product: "P", description: "Name & Address of the manufacturer", unit: "", required: "", offered: MANUFACTURER.replace("WEST BENGAL- 721301", "West Bengal -721301") }];
    const { rows } = compareGtp(real, { items: [{ title: "P", values: [{ particulars: "Name & Address of the manufacturer", value: MANUFACTURER, status: "OK" }] }] });
    expect(rows.map((r) => r.result)).toEqual(["Match"]);
    expect(MANUFACTURER).toMatch(/^LASER POWER & INFRA LIMITED WORKS 1: .* WORKS 2: .*721301$/);
  });

  it("text that differs only in case and spacing matches; digits and dots still count", () => {
    const one = (offered: string, value: string) => compareGtp([{ product: "P", description: "X", unit: "", required: "", offered }], { items: [{ title: "P", values: [{ particulars: "X", value, status: "OK" }] }] }).rows[0].result;
    expect(one("Stranded  circular compacted", "stranded circular Compacted")).toBe("Match");
    expect(one("1.1 kV", "11 kV")).toBe("Different");
  });
});

describe("values that say the same in other words (user, 15-Dec-26)", () => {
  it("a pair the AI found alike is a match, so it is not shown; any other stays different", () => {
    const real: RealRow[] = [
      { product: "P", description: "Rated voltage", unit: "", required: "", offered: "1100 V" },
      { product: "P", description: "Standard", unit: "", required: "", offered: "IS 7098" },
    ];
    const draft = { items: [{ title: "P", values: [{ particulars: "Rated voltage", value: "1.1 KV", status: "OK" }, { particulars: "Standard", value: "IS 14255", status: "OK" }] }] };
    const { rows } = compareGtp(real, draft, {}, new Set([valueKey("1.1 KV", "1100 V")]));
    expect(rows.map((r) => [r.particulars, r.result])).toEqual([["Rated voltage", "Match"], ["Standard", "Different"]]);
    expect(rows[0].reason).toContain("in other words");
  });
});

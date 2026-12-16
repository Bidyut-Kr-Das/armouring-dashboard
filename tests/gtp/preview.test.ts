// The preview window of the Enquiry desk: the .docx -> HTML conversion, what is shown / too large / download only, who may
// read a Real GTP file, and the AUTO GTP table over a stored draft (PGlite, the migration as written). The download is a
// fake: nothing here reaches Smartsheet. Made-up documents and rows only.
import JSZip from "jszip";
import { beforeAll, describe, expect, it } from "vitest";
import { realGtpFile, type GtpUser } from "../../lib/gtp/desk.ts";
import { docxToHtml, DOCX_MAX_BYTES, PREVIEW_MAX_BYTES, readCapped, realPreview } from "../../lib/gtp/preview.ts";
import { TABLES } from "../../lib/tables/defs.ts";
import { GTP_TABLES } from "../../lib/tables/defs-gtp.ts";
import { mayRead } from "../../lib/tables/handlers.ts";
import { defaultParams } from "../../lib/tables/params.ts";
import { fetchRows } from "../../lib/tables/query.ts";
import type { Db } from "../../lib/tender/sql.ts";
import { freshDb } from "./_db.ts";

const p = (text: string, pPr = "", rPr = "") => `<w:p>${pPr && `<w:pPr>${pPr}</w:pPr>`}<w:r>${rPr && `<w:rPr>${rPr}</w:rPr>`}<w:t xml:space="preserve">${text}</w:t></w:r></w:p>`;
const tc = (inner: string, tcPr = "") => `<w:tc><w:tcPr><w:tcW w:w="100"/>${tcPr}</w:tcPr>${inner}</w:tc>`;
const tr = (...cells: string[]) => `<w:tr>${cells.join("")}</w:tr>`;
async function docx(body: string): Promise<Uint8Array> {
  const zip = new JSZip();
  zip.file("word/document.xml", `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}<w:sectPr/></w:body></w:document>`);
  return zip.generateAsync({ type: "uint8array" });
}
const body = (html: string) => /<body>([\s\S]*)<\/body>/.exec(html)![1];

describe("docx to HTML", () => {
  it("keeps headings, paragraphs, bold, line breaks and tables with merged cells", async () => {
    const html = await docxToHtml(
      await docx(
        p("Sample title", `<w:pStyle w:val="Title"/><w:rPr><w:b/></w:rPr>`) +
          p("Item 1", `<w:pStyle w:val="Heading1"/>`) +
          `<w:p><w:r><w:t>Plain </w:t></w:r><w:r><w:rPr><w:b/><w:bCs/></w:rPr><w:t>bold</w:t></w:r><w:r><w:rPr><w:b w:val="0"/></w:rPr><w:t> not</w:t><w:br/><w:t>next</w:t><w:tab/><w:t>tabbed</w:t></w:r></w:p>` +
          `<w:p/>` +
          `<w:p><w:pPr><w:tabs><w:tab w:val="left" w:pos="720"/></w:tabs></w:pPr></w:p>` + // a tab stop, not text
          `<w:tbl><w:tblPr/><w:tblGrid><w:gridCol w:w="1"/></w:tblGrid>` +
          tr(tc(p("Description"), `<w:vMerge w:val="restart"/>`), tc(p("Unit"), `<w:vMerge w:val="restart"/>`), tc(p("Guaranteed Value"), `<w:gridSpan w:val="2"/>`)) +
          tr(tc(`<w:p/>`, `<w:vMerge/>`), tc(`<w:p/>`, `<w:vMerge/>`), tc(p("Required")), tc(p("Offered"))) +
          tr(tc(p("Voltage")), tc(p("kV")), tc(p("1.1")), tc(p("1.1") + p("second line"))) +
          `</w:tbl>` +
          p("After the table"),
      ),
    );
    expect(body(html)).toBe(
      "<h2>Sample title</h2><h3>Item 1</h3><p>Plain <b>bold</b> not<br>next tabbed</p>" +
        `<table><tr><td rowspan="2"><p>Description</p></td><td rowspan="2"><p>Unit</p></td><td colspan="2"><p>Guaranteed Value</p></td></tr>` +
        "<tr><td><p>Required</p></td><td><p>Offered</p></td></tr>" +
        "<tr><td><p>Voltage</p></td><td><p>kV</p></td><td><p>1.1</p></td><td><p>1.1</p><p>second line</p></td></tr></table>" +
        "<p>After the table</p>",
    );
    expect(html).toContain(`default-src 'none'`); // the page itself may load nothing
  });

  it("a table inside a cell stays inside it, and old-Word fallback copies are not repeated", async () => {
    const inner = `<w:tbl>${tr(tc(p("in")))}</w:tbl>`;
    const html = await docxToHtml(await docx(`<w:tbl>${tr(tc(p("a") + inner + `<w:p/>`), tc(p("b")))}</w:tbl><mc:AlternateContent><mc:Choice>${p("box")}</mc:Choice><mc:Fallback>${p("box")}</mc:Fallback></mc:AlternateContent>`));
    expect(body(html)).toBe("<table><tr><td><p>a</p><table><tr><td><p>in</p></td></tr></table></td><td><p>b</p></td></tr></table><p>box</p>");
  });

  it("escapes every piece of text: nothing from the file becomes a tag or an attribute", async () => {
    const hostile = `&lt;script&gt;alert(1)&lt;/script&gt; &amp;lt;b&amp;gt; &quot;x&quot; &#60;img src=x onerror=alert(1)&#x3E; 5 &gt; 3 &amp; 2 &lt; 4`;
    const html = await docxToHtml(await docx(p("x", `<w:pStyle w:val="Heading1&quot; onclick=&quot;alert(1)"/>`) + `<w:tbl>${tr(tc(p(hostile), `<w:gridSpan w:val="2&quot; onmouseover=&quot;x"/>`))}</w:tbl>` + `<w:p><w:r><w:instrText>HYPERLINK "javascript:alert(1)"</w:instrText><w:delText>gone</w:delText></w:r></w:p>`));
    const out = body(html);
    expect(out).toBe(`<p>x</p><table><tr><td><p>&lt;script&gt;alert(1)&lt;/script&gt; &amp;lt;b&amp;gt; &quot;x&quot; &lt;img src=x onerror=alert(1)&gt; 5 &gt; 3 &amp; 2 &lt; 4</p></td></tr></table>`);
    expect(out.replace(/<\/?(p|b|br|h[2-6]|table|tr|td)>/g, "")).not.toMatch(/[<>]/); // only our own bare tags
  });

  it("refuses what is not a Word file", async () => {
    await expect(docxToHtml(new TextEncoder().encode("not a zip"))).rejects.toThrow();
    const zip = new JSZip();
    zip.file("xl/workbook.xml", "<x/>");
    await expect(docxToHtml(await zip.generateAsync({ type: "uint8array" }))).rejects.toThrow("Not a Word document");
  });
});

describe("what the Real GTP pane shows", () => {
  const bytes = new Uint8Array([1, 2, 3]);
  const asked: number[] = [];
  const load = (file: Uint8Array | null) => async (max: number) => (asked.push(max), file);

  it("a PDF and an image go through as they are, by the file name's ending only", async () => {
    expect(await realPreview("GTP filled.PDF", load(bytes))).toEqual({ type: "application/pdf", bytes });
    expect(await realPreview("scan.jpeg", load(bytes))).toEqual({ type: "image/jpeg", bytes });
    expect(await realPreview("scan.png ", load(bytes))).toEqual({ type: "image/png", bytes });
    expect(asked).toEqual([DOCX_MAX_BYTES, PREVIEW_MAX_BYTES, PREVIEW_MAX_BYTES]); // a PDF is read up to the larger limit
  });

  it("a .docx comes back as HTML; a broken one says so", async () => {
    asked.length = 0;
    const out = await realPreview("GTP.docx", load(await docx(p("Hello"))));
    expect("html" in out && out.html).toContain("<p>Hello</p>");
    expect(asked).toEqual([DOCX_MAX_BYTES]);
    expect(await realPreview("GTP.docx", load(bytes))).toMatchObject({ status: 422 });
  });

  it("any other file shows its text, escaped: an .svg or .html never runs; nothing readable says so", async () => {
    const page = await realPreview("drawing.svg", load(new TextEncoder().encode(`<svg onload="alert(1)"><text>Rated voltage 1.1 kV</text></svg>`)));
    expect("html" in page && page.html).toContain("&lt;svg onload=&quot;alert(1)&quot;&gt;&lt;text&gt;Rated voltage 1.1 kV");
    expect("html" in page && page.html).not.toContain("<svg");
    const doc = await realPreview("GTP.doc", load(Buffer.concat([Buffer.from([0, 1]), Buffer.from("Conductor material Aluminium", "utf16le")])));
    expect("html" in doc && doc.html).toContain("Conductor material Aluminium");
    for (const name of ["GTP.pptx", "no ending", "constructor"]) expect(await realPreview(name, load(bytes)), name).toMatchObject({ status: 422 });
  });

  it("a PDF over the answer limit is shown as its text instead; a PDF is read up to the larger limit", async () => {
    expect(await realPreview("big.pdf", load(new Uint8Array(PREVIEW_MAX_BYTES + 1)))).toMatchObject({ status: 422 }); // not a real PDF: says it could not be read
    asked.length = 0;
    await realPreview("small.pdf", load(bytes));
    expect(asked).toEqual([DOCX_MAX_BYTES]);
  });

  it("a file over the limit is too large, by its stated length or found while reading", async () => {
    expect(await realPreview("big.pdf", load(null))).toMatchObject({ status: 413 });
    expect(await readCapped(new Response("12345", { headers: { "Content-Length": "5" } }), 4)).toBeNull();
    const parts = new ReadableStream<Uint8Array>({ start: (c) => (c.enqueue(new Uint8Array(3)), c.enqueue(new Uint8Array(3)), c.close()) });
    expect(await readCapped(new Response(parts), 4)).toBeNull(); // no Content-Length: counted while read
    expect(Buffer.from((await readCapped(new Response("12345"), 5))!).toString()).toBe("12345");
  });
});

describe("rights and the AUTO GTP table", () => {
  const viewer: GtpUser = { email: "viewer@example.com", role: "viewer" };
  const def = GTP_TABLES["gtp-auto-values"];
  let db: Awaited<ReturnType<typeof freshDb>>;
  const page = async (key: string, more = {}) => (await fetchRows(def, { ...defaultParams(def, "FLOW", key), ...more }, db.env)).rows;

  beforeAll(async () => {
    db = await freshDb();
    const draft = (value: string) => ({
      items: [
        { title: "Item A", erpCode: "A1", flags: [], values: [
          { sl: "1", param: "maker", particulars: "Maker", unit: "", value, sourceType: "CONSTANT", sourceRef: "Company name", status: "OK" },
          { sl: "2", param: "kv", particulars: "Voltage <grade>", unit: "kV", value: "1.1", sourceType: "ERP", sourceRef: "row 7", tenderValue: "1.1", tenderRef: "spec.pdf p.4", flag: "Check the grade" },
        ] },
        { title: "Item B", erpCode: "B1", flags: ["x"], values: [{ sl: "1", param: "len", particulars: "Drum length", unit: "m", value: "", tenderValue: "500", status: "MISSING" }] },
        { title: "Item C (nothing read)", erpCode: "C1", flags: [] },
      ],
    });
    await db.pg.exec(`
      INSERT INTO gtp_docket ("id", "docketNumber", "utility", "partyName", "updatedAt") VALUES ('d1', 'ENQ-00001-25-26', 'U', 'P', now()), ('d2', 'ENQ-00002-25-26', 'U', 'P', now()), ('d3', 'ENQ-00003-25-26', 'U', 'P', now());
      INSERT INTO gtp_smartsheet_file VALUES ('9001', 'ENQ-00001-25-26', 'GTP filled.docx');
      INSERT INTO gtp_auto_run ("id", "recordId", "status", "result", "createdAt") VALUES
        ('old', 'd1', 'done', '${JSON.stringify(draft("Old Maker"))}', '2026-12-01'),
        ('new', 'd1', 'done', '${JSON.stringify(draft("New Maker"))}', '2026-12-02'),
        ('failed', 'd1', 'failed', NULL, '2026-12-03'),
        ('running', 'd2', 'running', NULL, '2026-12-03'),
        ('odd', 'd3', 'done', '{"items": "not a list"}', '2026-12-03');`);
  }, 120_000);

  it("a Real GTP file is for a signed-in reader, and only a file the daily job listed", async () => {
    const q: Db = { query: (text, params) => db.pg.query(text, params) };
    expect(await realGtpFile(q, viewer, "9001")).toEqual({ ok: true, name: "GTP filled.docx" });
    expect(await realGtpFile(q, null, "9001")).toMatchObject({ ok: false, status: 401 });
    expect(await realGtpFile(q, { email: "cars@example.com", role: "asset" }, "9001")).toMatchObject({ ok: false, status: 401 });
    expect(await realGtpFile(q, viewer, "1234")).toMatchObject({ ok: false, status: 404 });
    expect(await realGtpFile(q, viewer, "9001 OR 1=1")).toMatchObject({ ok: false, status: 400 });
  });

  it("the AUTO GTP table is registered, for signed-in readers only", async () => {
    expect(TABLES["gtp-auto-values"]).toBe(def);
    expect(await mayRead(def, async () => null)).toBe(false);
    expect(await mayRead(def, async () => "asset")).toBe(false);
    expect(await mayRead(def, async () => "viewer")).toBe(true);
  });

  it("shows the values of the newest finished draft, in the draft's order, with source and tender requirement, never a status", async () => {
    const rows = await page("d1");
    expect(rows.map(({ n, ...r }) => (void n, r))).toEqual([
      { item: "Item A", sl: "1", particulars: "Maker", unit: "", value: "New Maker", source: "CONSTANT: Company name", tender: "", flag: "" },
      { item: "Item A", sl: "2", particulars: "Voltage <grade>", unit: "kV", value: "1.1", source: "ERP: row 7", tender: "1.1 (spec.pdf p.4)", flag: "Check the grade" },
      { item: "Item B", sl: "1", particulars: "Drum length", unit: "m", value: "", source: "", tender: "500", flag: "" },
    ]);
    expect((await page("d1", { text: { particulars: "drum" } })).map((r) => r.particulars)).toEqual(["Drum length"]);
  });

  it("no finished draft, another docket's id or a draft of an odd shape: no rows, no error", async () => {
    for (const key of ["d2", "d3", "nobody", ""]) expect(await page(key), key).toEqual([]);
  });
});

// From laser-gtp-generation scratch/test-fidelity.ts and test-footer-render.ts (which wrote files to look at): a small
// made-up workbook goes through the Excel parser and the DOCX renderer, and what they wrote is checked here.
// The PDF itself needs a browser and is not rendered in tests; its templates are compiled with the same data.
import { beforeAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import ExcelJS from "exceljs";
import Handlebars from "handlebars";
import JSZip from "jszip";
import { parseWorkbooksToGTPTables } from "../../lib/gtp/excel-to-gtp.ts";
import { generateGTPDocx } from "../../lib/gtp/generate-gtp-docx.ts";
import { splitGtpTablesBySize } from "../../lib/gtp/split-gtp-tables.ts";
import type { GTPTable } from "../../lib/gtp/types.ts";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gtp-test-"));
let tables: GTPTable[];

beforeAll(async () => {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Sheet1");
  ws.columns = [{ width: 15 }, { width: 25 }, { width: 12 }, { width: 18 }];
  ws.getCell("A1").value = "GTP TABLE TITLE";
  ws.mergeCells("A1:D1");
  for (const [ref, v] of [["A2", "Sl. No."], ["B2", "Description"], ["C2", "Qty"], ["D2", "Date"]] as const) {
    ws.getCell(ref).value = v;
    ws.getCell(ref).font = { bold: true };
    ws.getCell(ref).border = { bottom: { style: "medium" } };
  }
  ws.getCell("A3").value = 1;
  ws.getCell("B3").value = "Item one";
  ws.getCell("C3").value = 1234.5;
  ws.getCell("C3").numFmt = "#,##0.00";
  ws.getCell("D3").value = new Date(Date.UTC(2026, 6, 7));
  ws.getCell("D3").numFmt = "dd-mm-yyyy";
  ws.getCell("A5").value = "SECTION";
  ws.mergeCells("A5:A6");
  ws.getCell("B5").value = "detail row 5";
  ws.getCell("C5").value = 2;
  ws.getCell("B6").value = "detail row 6";
  const file = path.join(dir, "source.xlsx");
  await wb.xlsx.writeFile(file);
  tables = await parseWorkbooksToGTPTables([file]);
});

describe("excel to GTP tables", () => {
  it("keeps merges, bold, borders, number and date formats and the column widths", () => {
    expect(tables).toHaveLength(1);
    const [t] = tables;
    expect([t.sheetName, t.sourceFile, t.columnWidths]).toEqual(["Sheet1", "source.xlsx", [15, 25, 12, 18]]);
    expect(t.rows[0].cells).toEqual([{ text: "GTP TABLE TITLE", colspan: 4 }]);
    expect(t.rows[1].cells.map((c) => [c.text, c.bold, c.borders?.bottom?.style])).toEqual([["Sl. No.", true, "medium"], ["Description", true, "medium"], ["Qty", true, "medium"], ["Date", true, "medium"]]);
    expect(t.rows[2].cells.map((c) => c.text)).toEqual(["1", "Item one", "1,234.50", "07-07-2026"]);
    expect(t.rows[4].cells[0]).toMatchObject({ text: "SECTION", rowspan: 2 });
    expect(t.rows[5].cells[0].text).toBe("detail row 6");
  });

  it("a sheet with no repeated size groups is not split", () => {
    expect(splitGtpTablesBySize(tables)).toHaveLength(1);
  });
});

describe("GTP document", () => {
  const data = () => ({ owner: "MOCK OWNER", project: "MOCK PROJECT", contractor: "MOCK CONTRACTOR", loiNo: "MOCK LOI", tables });
  const text = (xml: string) => xml.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

  it.each(["portrait", "landscape"] as const)("DOCX, %s: page, title block, table and the letterhead footer", async (orientation) => {
    const outputPath = path.join(dir, `${orientation}.docx`);
    const buffer = await generateGTPDocx(data(), { outputPath, orientation });
    expect(fs.readFileSync(outputPath).equals(buffer)).toBe(true);
    const zip = await JSZip.loadAsync(buffer);
    const doc = await zip.file("word/document.xml")!.async("string");
    expect(doc).toContain(orientation === "landscape" ? 'w:w="16838" w:h="11906" w:orient="landscape"' : 'w:w="11906" w:h="16838" w:orient="portrait"');
    for (const s of ["GTP TABLE TITLE", "Item one", "1,234.50", "detail row 6"]) expect(text(doc)).toContain(s);
    expect(text(await zip.file("word/header1.xml")!.async("string"))).toContain("OWNER MOCK OWNER PROJECT MOCK PROJECT CONTRACTOR MOCK CONTRACTOR LOI NO. MOCK LOI");
    // The letterhead footer and its three graphics come from templates/gtp/letterhead-footer.
    expect(text(await zip.file("word/footer1.xml")!.async("string"))).toContain("Laser Power &amp; Infra Limited");
    for (const media of ["image2.png", "image3.png", "image4.emf"]) expect(zip.file(`word/media/${media}`), media).not.toBeNull();
    expect(await zip.file("[Content_Types].xml")!.async("string")).toContain('Extension="emf"');
  });

  it("title block: none leaves it out, custom shows the rows given", async () => {
    const header = async (o: Parameters<typeof generateGTPDocx>[1]) => text(await (await JSZip.loadAsync(await generateGTPDocx(data(), o))).file("word/header1.xml")!.async("string"));
    expect(await header({ outputPath: path.join(dir, "none.docx"), titleBlockMode: "none" })).not.toContain("MOCK OWNER");
    const custom = await header({ outputPath: path.join(dir, "custom.docx"), titleBlockMode: "custom", titleBlockCustomRows: [{ label: "PACKAGE", value: "PKG-1" }] });
    expect(custom).toContain("PACKAGE PKG-1");
    expect(custom).not.toContain("MOCK OWNER");
  });

  it("PDF templates are in templates/gtp and compile with the generator's data", () => {
    const read = (name: string) => Handlebars.compile(fs.readFileSync(path.join(process.cwd(), "templates", "gtp", name), "utf8"));
    const common = { contentWidthPx: 717, logoBase64: "data:,", signatureBase64: "data:,", footerDetailsBase64: "data:,", footerBarWidthPx: 717, footerBarHeightPx: 91 };
    expect(read("gtp_header.hbs")({ ...common, titleBlockRows: [{ label: "OWNER", value: "MOCK <OWNER>" }] })).toContain("MOCK &lt;OWNER&gt;");
    expect(read("gtp_footer.hbs")(common)).toContain('class="pageNumber"');
    const body = read("gtp_template.hbs")({ ...common, tables: [{ sheetName: "S", colPcts: ["50.00", "50.00"], headerRows: [{ cells: [{ text: "Head", style: "", colspan: 2 }] }], bodyRows: [{ cells: [{ text: "a & b", style: "" }, { text: "c", style: "" }] }] }] });
    expect(body).toContain("a &amp; b");
    for (const f of ["laser-logo.jpeg", "puja-mam-signature.jpeg", "footer-company-details.jpeg"]) expect(fs.existsSync(path.join(process.cwd(), "templates", "gtp", f)), f).toBe(true);
  });
});

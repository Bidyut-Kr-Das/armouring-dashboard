// Reading tender files (lib/gtp/auto/tender.ts) with a fake AI: no call leaves the machine. Made-up documents.
import { beforeEach, describe, expect, it, vi } from "vitest";
import JSZip from "jszip";
import * as XLSX from "xlsx";

const calls: Record<string, unknown>[] = [];
let answer: unknown = {};
let stopReason = "end_turn";
vi.mock("@anthropic-ai/sdk", () => ({
  default: class {
    beta = {
      messages: {
        stream: (body: Record<string, unknown>) => {
          calls.push(body);
          return { finalMessage: async () => ({ usage: { input_tokens: 100, output_tokens: 20, cache_read_input_tokens: 5 }, stop_reason: stopReason, content: [{ type: "text", text: JSON.stringify(answer) }] }) };
        },
      },
    };
  },
}));

const { classifyFiles, extractFromFile, fileToPages } = await import("../../lib/gtp/auto/tender.ts");

beforeEach(() => {
  calls.length = 0;
  stopReason = "end_turn";
});

describe("tender file text", () => {
  it("a workbook gives one page per sheet, a Word file one page, anything else a flag", async () => {
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([["Item", "Qty"], ["Cable A", 5]]), "BOQ");
    expect(await fileToPages("boq.xlsx", XLSX.write(book, { type: "buffer", bookType: "xlsx" }))).toEqual({ pages: ["[Sheet: BOQ]\nItem,Qty\nCable A,5"] });

    const zip = new JSZip();
    zip.file("word/document.xml", "<w:document><w:p><w:r><w:t>Clause 1 &amp; 2</w:t></w:r></w:p><w:tbl><w:tr><w:tc><w:p><w:t>a</w:t></w:p></w:tc><w:tc><w:p><w:t>b</w:t></w:p></w:tc></w:tr></w:tbl></w:document>");
    const word = await fileToPages("spec.docx", await zip.generateAsync({ type: "nodebuffer" }));
    expect(word.pages).toHaveLength(1);
    expect(word.pages[0]).toContain("Clause 1 & 2");

    expect(await fileToPages("drawing.dwg", Buffer.from("x"))).toEqual({ pages: [], flag: "File type .dwg is not read" });
    expect((await fileToPages("broken.pdf", Buffer.from("not a pdf"))).pages).toEqual([]);
  });
});

describe("AI reading (faked)", () => {
  const file = { name: "Form.xlsx", source: "test", pages: ["Sl 1 Standard length 500 m\nSl 2 Make"], kind: "CLIENT_GTP_FORMAT" as const };

  it("asks claude-opus-5-5 with the fallback switched on and structured output; counts the tokens", async () => {
    answer = { files: [{ index: 0, kind: "TS" }, { index: 7, kind: "BOQ" }] };
    const files = [{ name: "Spec.pdf", source: "test", pages: ["Technical specification"] }, { name: "scan.pdf", source: "test", pages: [] }];
    const meter = { input: 0, output: 0 };
    await classifyFiles(files, meter);
    expect(files.map((f) => (f as { kind?: string }).kind)).toEqual(["TS", undefined]); // unreadable file not sent; unknown index ignored
    expect(meter).toEqual({ input: 105, output: 20 });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ model: "claude-opus-5-5", betas: ["server-side-fallback-2026-07-01"], fallbacks: "default", max_tokens: 4000, output_config: { effort: "low" } });
    expect((calls[0].output_config as { format?: { type?: string } }).format?.type).toBe("json_schema");
  });

  it("a client form: a specified value is kept only when its quote is on the page", async () => {
    answer = {
      items: [],
      client_format_rows: [
        { sl: "1", particulars: "Standard length", unit: "m", param: "drum_length", specified: "500 m", page: 1, quote: "Standard length 500 m" },
        { sl: "2", particulars: "Make", unit: "", param: "manufacturer", specified: "Any Maker", page: 1, quote: "Make: Any Maker" }, // not on the page
      ],
      format_item_indexes: [0],
    };
    const out = await extractFromFile(file, ["Cable A"], { input: 0, output: 0 });
    expect(out.requirements).toEqual([]);
    expect(out.format).toEqual({
      rows: [{ sl: "1", particulars: "Standard length", unit: "m", param: "drum_length", specified: "500 m", specifiedRef: "Form.xlsx p.1" }, { sl: "2", particulars: "Make", unit: "", param: "manufacturer" }],
      itemIndexes: [0],
    });
    expect(calls[0]).toMatchObject({ max_tokens: 16000, output_config: { effort: "medium" } });
  });

  it("a refusal or a cut-off answer is an error, never a half reading; an over-long document is not sent", async () => {
    stopReason = "refusal";
    await expect(extractFromFile(file, ["Cable A"], { input: 0, output: 0 })).rejects.toThrow("AI stopped early (refusal)");
    calls.length = 0;
    await expect(extractFromFile({ ...file, pages: ["x".repeat(400_001)] }, ["Cable A"], { input: 0, output: 0 })).rejects.toThrow(/too long/);
    expect(calls).toHaveLength(0);
  });
});

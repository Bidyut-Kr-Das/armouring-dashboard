// The date of test and any special construction of a type test report, read by the AI from the report's PDF (user, 17-Dec-26), by the rules the
// tests were read with (docs/standard-csd-and-type-tests.md): only what the report itself says, with its words and page; nothing is worked out.
import type Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { PDFDocument } from "pdf-lib";
import { z } from "zod";

export const READ_MODEL = "claude-haiku-5-5";
/** The certificate and the sample's description are on the first pages; the rest is read only when they give no date of test. */
const FIRST_PAGES = 6, MAX_PAGES = 40;

export const SPECIALS = ["FR (flame retardant)", "FRLS", "FRLSH", "LSZH / zero halogen", "Fire survival", "HR-85 (heat resisting)", "Water blocking / water tight", "Anti-termite / anti-rodent",
  "UV resistant", "Anti-tracking", "Oil resistant", "Greased conductor", "Aluminium clad steel core", "High temperature low sag conductor", "Trapezoidal / compact overhead conductor", "Other"] as const;

const Reading = z.object({
  test_from: z.string().nullable().describe("First day of testing, YYYY-MM-DD"),
  test_to: z.string().nullable().describe("Last day of testing, YYYY-MM-DD; the same day when only one is given"),
  test_date_words: z.string().nullable().describe("The report's own words that state the date of test, copied"),
  test_date_page: z.number().int().nullable(),
  specials: z.array(z.object({ kind: z.enum(SPECIALS), other: z.string().nullable().describe("Only for Other: what it is, in a few words"), words: z.string().describe("The report's own words, copied"), page: z.number().int() })),
});
export type Reading = z.infer<typeof Reading>;

const PROMPT = `This is a type test report or certificate of a cable or an overhead conductor, often a scan. Read only what is printed in it; never work anything out or fill anything in.

1. Date of test: the day or period the tests were done, as the report states it ("Date(s) of test", "Date of testing", "Test started / completed", "Period of testing", "Date of performance"). Indian order: day-month-year.
Not the date of issue or of the report, not the date the sample was received, not the date on the letter or work order. If the report gives only those, the date of test is null.
Several test dates on different tests: the first and the last of them.

2. Special construction of the tested sample: list one only when the report names it for this sample, in its description, type code or construction.
A type code counts: "...FRLS", "...FRLSH", "...FR" after the code (A2XFYFRLS, YWY-FR), "HR-85" or "HR PVC".
Greased conductor: the sample is called greased, or a weight of grease is given for it.
Water blocking means water swellable tape, yarn or powder, or a water tight cable; a water absorption or water penetration test alone does not count.
Not special, so never listed: conductor and insulation material (aluminium, copper, XLPE, PVC), screens, inner sheath, armour, stranding, shaped or compacted cable cores, voltage, size, colour, drum, and ordinary AAC, AAAC, ACSR, AB cable or covered conductor.
A test that was done is not a construction: a flammability, oxygen index or smoke density test does not by itself make the cable FR or FRLS.
None named: an empty list.

Pages are counted from 1 in this file.`;

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const real = (d: string | null) => (d && DAY.test(d) && new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d ? d : null);

export type Detail = { testFrom: string | null; testTo: string | null; testDateWords: string | null; testDatePage: number | null; special: string | null; specialWords: string | null; specialPage: number | null };
/** The reading as it is kept: an impossible date, or one after `today`, is not a date of test; the year must stand in the words quoted. */
export function detailOf(r: Reading, today: string): Detail {
  let from = null as string | null, to = null as string | null;
  try { to = real(r.test_to ?? r.test_from); from = real(r.test_from) ?? to; } catch { from = to = null; }
  const words = r.test_date_words?.trim() ?? "";
  if (!from || !to || from > to || to > today || !words.includes(to.slice(2, 4)) || from < "1990") from = to = null;
  const specials = r.specials.filter((s) => s.words.trim() && (s.kind !== "Other" || s.other?.trim())).sort((a, b) => SPECIALS.indexOf(a.kind) - SPECIALS.indexOf(b.kind));
  return {
    testFrom: from, testTo: to, testDateWords: from ? words : null, testDatePage: from ? r.test_date_page : null,
    special: [...new Set(specials.map((s) => (s.kind === "Other" ? s.other!.trim() : s.kind)))].join(", ") || null,
    specialWords: [...new Set(specials.map((s) => s.words.trim()))].join(" | ") || null, specialPage: specials[0]?.page ?? null,
  };
}

async function pages(pdf: Uint8Array, n: number): Promise<{ data: Uint8Array; all: boolean }> {
  const src = await PDFDocument.load(pdf, { ignoreEncryption: true });
  if (src.isEncrypted || src.getPageCount() <= n) return { data: pdf, all: true }; // an encrypted file's pages copy as blank ones
  const out = await PDFDocument.create();
  for (const p of await out.copyPages(src, Array.from({ length: n }, (_, i) => i))) out.addPage(p);
  return { data: await out.save(), all: false };
}

type Client = { messages: Pick<Anthropic["messages"], "parse"> };
export async function readTypeTest(client: Client, pdf: Uint8Array, today: string, model = READ_MODEL): Promise<Detail & { tokens: [number, number] }> {
  const tokens: [number, number] = [0, 0];
  const ask = async (data: Uint8Array) => {
    if (data.length > 22_000_000) throw new Error("larger than the reader takes"); // 32 MB a request, in base64
    const res = await client.messages.parse({
      model, max_tokens: 8000,
      messages: [{ role: "user", content: [{ type: "document", source: { type: "base64", media_type: "application/pdf", data: Buffer.from(data).toString("base64") } }, { type: "text", text: PROMPT }] }],
      output_config: { effort: "low", format: zodOutputFormat(Reading) },
    });
    tokens[0] += res.usage.input_tokens; tokens[1] += res.usage.output_tokens;
    if (res.stop_reason !== "end_turn" || !res.parsed_output) throw new Error(`not read: ${res.stop_reason}`);
    return detailOf(res.parsed_output, today);
  };
  const first = await pages(pdf, FIRST_PAGES);
  let out = await ask(first.data);
  if (!out.testTo && !first.all) {
    const whole = await ask((await pages(pdf, MAX_PAGES)).data);
    out = whole.special || !out.special ? whole : { ...whole, special: out.special, specialWords: out.specialWords, specialPage: out.specialPage };
  }
  return { ...out, tokens };
}

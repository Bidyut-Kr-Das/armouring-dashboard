// npm run read:type-tests [-- --limit 20] [-- --again]
// The AI reads the date of test and any special construction from every type test report not read yet, into type_test_detail
// (lib/tender/standard/type-test-read.ts): the reports of the Type test reports page (web links), and the Type Test ledger's certificates on the
// office server (TYPE_TEST_FILES_PATH, the "Updated TTR" folder), so run it on an office machine. Each report is saved as it is read: a stopped
// run goes on where it was. --again reads every report afresh. Needs DATABASE_URL and an Anthropic key.
import { readFile } from "node:fs/promises";
import path from "node:path";
import Anthropic from "@anthropic-ai/sdk";

for (const f of [".env.local", ".env"]) {
  try {
    process.loadEnvFile(f);
  } catch {}
}
const { dbFor } = await import("../lib/db.ts");
const { TYPE_TEST_REPORTS, istToday } = await import("../lib/tender/standard/index.ts");
const { READ_MODEL, readTypeTest } = await import("../lib/tender/standard/type-test-read.ts");

const arg = process.argv.indexOf("--limit"), limit = arg > 0 ? Number(process.argv[arg + 1]) : Infinity;
const root = path.resolve(process.env.TYPE_TEST_FILES_PATH?.trim() || "\\\\192.168.1.242\\tender laser\\MD Work\\Updated TTR");
const db = dbFor("kgp"), client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY || process.env.CLAUDE_API_KEY, maxRetries: 6 });

const ledger = await db.$queryRaw<{ file: string }[]>`SELECT DISTINCT data->>'Certificate file' AS file FROM sheet_snapshot WHERE sheet_key = 'TYPE_TEST_LEDGER' AND tab_name = 'TTR JIST' AND nullif(data->>'Certificate file', '') IS NOT NULL`;
const done = new Set(process.argv.includes("--again") ? [] : (await db.typeTestDetail.findMany({ select: { file: true } })).map((d) => d.file));
const files = [...TYPE_TEST_REPORTS.filter((t) => t.result !== "File does not open").map((t) => t.url), ...ledger.map((r) => r.file)].filter((f) => !done.has(f)).slice(0, limit);
console.log(`${files.length} reports to read, ${done.size} read before`);

async function load(file: string): Promise<Uint8Array> {
  if (file.startsWith("https://")) {
    const res = await fetch(file);
    if (!res.ok) throw new Error(`link answers ${res.status}`);
    return new Uint8Array(await res.arrayBuffer());
  }
  const full = path.join(root, file); // the ledger's links may name a folder beside "Updated TTR", nothing further up
  if (!full.startsWith(path.dirname(root) + path.sep)) throw new Error("outside the type test folder");
  return new Uint8Array(await readFile(full));
}
const day = (d: string | null) => (d ? new Date(`${d}T00:00:00Z`) : null);
const failed: string[] = [], tokens = [0, 0];
let next = 0, saved = 0;
await Promise.all(Array.from({ length: 8 }, async () => {
  while (next < files.length) {
    const file = files[next++];
    try {
      const r = await readTypeTest(client, await load(file), istToday());
      tokens[0] += r.tokens[0]; tokens[1] += r.tokens[1];
      const data = { testFrom: day(r.testFrom), testTo: day(r.testTo), testDateWords: r.testDateWords, testDatePage: r.testDatePage, specialConstruction: r.special, specialWords: r.specialWords, specialPage: r.specialPage, model: READ_MODEL, readAt: new Date() };
      await db.typeTestDetail.upsert({ where: { file }, create: { file, ...data }, update: data });
      if (++saved % 50 === 0) console.log(`${saved} of ${files.length}`);
    } catch (e) {
      failed.push(`${file}: ${e instanceof Error ? e.message.slice(0, 160) : String(e)}`);
    }
  }
}));
console.log(`Read ${saved}, not read ${failed.length}; tokens in ${tokens[0]}, out ${tokens[1]}`);
for (const f of failed) console.log("  " + f);
await db.$disconnect();

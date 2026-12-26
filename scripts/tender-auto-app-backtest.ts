// node scripts/tender-auto-app-backtest.ts --n=100 [--since=2026-11-01]
// The automatic APP (lib/tender-desk/auto-app.ts) measured against people: takes tenders a person gave APP to, asks
// Claude for the facts, applies the rule, and counts how often the rule gives the person's answer. Writes nothing.
// It asks Claude once per tender, so it costs API money (the run prints the tokens used). The sample is the same
// every time for the same --n and --since; tenders the automatic APP decided itself are left out.
import Anthropic from "@anthropic-ai/sdk";
import { dbFor } from "../lib/db.ts";
import { askFacts, AUTO_APP_MODEL, systemPrompt, tenderText, verdictOf, type AutoAppClient } from "../lib/tender-desk/auto-app.ts";
import { itemSchedules } from "../lib/tender-desk/auto-app-run.ts";

for (const f of [".env.local", ".env"]) {
  try {
    process.loadEnvFile(f);
  } catch {}
}
const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const n = Math.min(1000, Math.max(1, Number(arg("n") ?? 50)));
const since = arg("since") ?? "2026-11-01";
if (!/^\d{4}-\d\d-\d\d$/.test(since)) throw new Error(`--since=${since} is not a date (YYYY-MM-DD)`);
if (!process.env.CLAUDE_API_KEY) throw new Error("CLAUDE_API_KEY is not set");

const db = dbFor("kgp");
type Row = { id: number; tenderType: string; organization: string | null; tenderBrief: string | null; itemCategory: string | null; quantity: string | null; totalQuantity: string | null; boqTitle: string | null; boqSummary: string | null; category: string | null; subCategory: string | null; value: string | null; app: "YES" | "NO"; remarks: string | null };
// Before the migration is applied the record table is not there: nothing has been decided automatically yet.
const [{ t: recorded }] = (await db.$queryRawUnsafe(`SELECT to_regclass('tender_auto_app')::text AS t`)) as { t: string | null }[];
const rows = (await db.$queryRawUnsafe(
  `SELECT m.id, m."tenderType", m.organization, m."tenderBrief", m."itemCategory", m.quantity, m."totalQuantity", m."boqTitle", m."boqSummary", m.category, m."subCategory", m.value, m.app, m.remarks
     FROM tender_merged m WHERE m.app <> 'NOT_DECIDED' AND m."createdAt" >= $1::date AND m."aiRelevanceValid"
      ${recorded ? "AND NOT EXISTS (SELECT 1 FROM tender_auto_app a WHERE a.tender_id = m.id AND a.applied)" : ""}
    ORDER BY md5(m.id::text) LIMIT $2`,
  since,
  n,
)) as Row[];

// The same client the job uses, with the tokens of each answer added up.
const real = new Anthropic({ apiKey: process.env.CLAUDE_API_KEY });
const used = { input: 0, cacheWrite: 0, cacheRead: 0, output: 0 };
const client = {
  beta: {
    messages: {
      parse: async (p: Parameters<typeof real.beta.messages.parse>[0]) => {
        const r = await real.beta.messages.parse(p);
        used.input += r.usage.input_tokens;
        used.cacheWrite += r.usage.cache_creation_input_tokens ?? 0;
        used.cacheRead += r.usage.cache_read_input_tokens ?? 0;
        used.output += r.usage.output_tokens;
        return r;
      },
    },
  },
} as unknown as AutoAppClient;

const system = systemPrompt(await itemSchedules(db));
const out: { r: Row; verdict: string; note: string }[] = [];
const queue = [...rows];
const t0 = Date.now();
await Promise.all(
  Array.from({ length: 4 }, async () => {
    for (let r = queue.shift(); r; r = queue.shift()) {
      const { text, cut } = tenderText(r);
      const f = await askFacts(client, system, text);
      const v = !f ? { verdict: "LEAVE", note: "Left to a person: the tender could not be read" } : cut ? { verdict: "LEAVE", note: "Left to a person: text too long" } : verdictOf(f);
      out.push({ r, ...v });
    }
  }),
);

const yn = (xs: typeof out) => `${xs.filter((x) => x.r.app === "YES").length} yes, ${xs.filter((x) => x.r.app === "NO").length} no`;
const decided = out.filter((x) => x.verdict !== "LEAVE");
const right = decided.filter((x) => x.verdict === x.r.app);
console.log(`Model ${AUTO_APP_MODEL}. ${out.length} tenders a person decided since ${since} (${yn(out)}), read in ${Math.round((Date.now() - t0) / 1000)} s.`);
for (const v of ["YES", "NO", "LEAVE"]) {
  const g = out.filter((x) => x.verdict === v);
  console.log(`  rule ${v.padEnd(5)} ${String(g.length).padStart(4)}   people: ${yn(g)}${v === "LEAVE" || !g.length ? "" : `   same as the person: ${Math.round((100 * g.filter((x) => x.verdict === x.r.app).length) / g.length)}%`}`);
}
console.log(`The rule decides ${decided.length} of ${out.length} (${Math.round((100 * decided.length) / out.length)}%); the same as the person on ${right.length} (${decided.length ? Math.round((100 * right.length) / decided.length) : 0}%).`);
const by = Map.groupBy(out, (x) => x.note.replace(/\(.*$/, "").replace(/[\d.]+ km.*$/, "").replace(/,\s*$/, "").trim());
console.log("\nBy reason:");
for (const [k, g] of [...by].sort((a, b) => b[1].length - a[1].length)) console.log(`  ${String(g.length).padStart(4)}  ${k.padEnd(52)} people: ${yn(g)}`);
console.log("\nWhere the rule and the person differ:");
for (const x of decided.filter((x) => x.verdict !== x.r.app)) console.log(`  #${x.r.id} person ${x.r.app}${x.r.remarks?.trim() ? ` ("${x.r.remarks.trim().slice(0, 40)}")` : ""} | ${x.note} | ${(x.r.tenderBrief ?? "").replace(/\s+/g, " ").slice(0, 130)}`);
console.log(`\nTokens: ${used.input} input, ${used.cacheWrite} written to cache, ${used.cacheRead} read from cache, ${used.output} output.`);
await db.$disconnect();

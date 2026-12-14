// npm run khg:sync: the Capital Goods Vendor Master (Google Sheet, read only) → schema khg, the MD's KHG website database.
// Nothing is written to the sheet and nothing is sent. Runs anywhere with .env.local (service account + DATABASE_URL).
import { dbFor } from "../lib/db.ts";
import { CG_SHEET_ID } from "../lib/khg/parse.ts";
import { readSheet, syncCapitalGoods } from "../lib/khg/sync.ts";

for (const f of [".env.local", ".env"]) {
  try {
    process.loadEnvFile(f);
  } catch {}
}
const db = dbFor("kgp");
const r = await syncCapitalGoods(db, await readSheet(CG_SHEET_ID));
console.log("loaded", r.counts);
console.log("skipped", r.skipped);
await db.$disconnect();

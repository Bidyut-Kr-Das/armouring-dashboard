// npm run import:legal -- <file.json> <MD's sign-in address> [--dry]
// Moves the MD's Legal app records into legal_subject / legal_card once (lib/legal/import.ts). --dry only counts.
// The file holds case facts: keep it outside the repository and delete it after the import. Needs DATABASE_URL.
import { readFileSync } from "node:fs";
import { dbFor } from "../lib/db.ts";
import { importLegal, type LegalExport } from "../lib/legal/import.ts";

for (const f of [".env.local", ".env"]) {
  try {
    process.loadEnvFile(f);
  } catch {}
}
const [file, by] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
if (!file || !by?.includes("@") || !process.env.DATABASE_URL) {
  console.error("Usage: npm run import:legal -- <file.json> <MD's sign-in address> [--dry]   (DATABASE_URL must be set)");
  process.exit(1);
}
const dry = process.argv.includes("--dry");
const db = dbFor("kgp");
try {
  const r = await importLegal(db, JSON.parse(readFileSync(file, "utf8")) as LegalExport, by.toLowerCase(), dry);
  console.log(`${dry ? "Would add" : "Added"} ${r.subjects} subjects and ${r.cards} cards; ${r.already} were already here.`);
  if (r.noSubject.length) console.log(`Left out, no such subject: ${r.noSubject.join(", ")}`);
} finally {
  await db.$disconnect();
}

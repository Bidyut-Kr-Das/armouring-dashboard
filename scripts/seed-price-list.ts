// Copies the Circulars sheet's "price list" tab into sheet_snapshot once (Puja, 26-Dec-26): node scripts/seed-price-list.ts
// Needs DATABASE_URL and the Google service account (GOOGLE_SERVICE_ACCOUNT_* or TENDER_GOOGLE_*) in .env. Safe to re-run: the tab is
// replaced whole, as the daily sheets sync and the Enquiries page's "Refresh data" do.
import { PrismaNeon } from "@prisma/adapter-neon";
import { PrismaClient } from "../lib/generated/prisma/client.ts";
import { prismaDb } from "../lib/tender/sql.ts";
import { syncPriceList } from "../lib/tender/sync/gsheets.ts";

for (const f of [".env.local", ".env"]) {
  try {
    process.loadEnvFile(f);
  } catch {}
}
if (!process.env.DATABASE_URL) {
  console.error("Usage: node scripts/seed-price-list.ts   (needs DATABASE_URL in .env)");
  process.exit(1);
}
const prisma = new PrismaClient({ adapter: new PrismaNeon({ connectionString: process.env.DATABASE_URL }) });
try {
  const r = await syncPriceList(prismaDb(prisma, 120_000));
  const rows = (await prisma.$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n FROM sheet_snapshot WHERE sheet_key = 'CIRCULARS' AND tab_name = 'price list'`)[0]?.n;
  console.log(r.failed.length ? `price list NOT read: ${r.failed.join(", ")}` : `price list copied: ${rows} rows`);
  process.exitCode = r.failed.length ? 1 : 0;
} finally {
  await prisma.$disconnect();
}

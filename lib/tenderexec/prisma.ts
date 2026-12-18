// The tender executive dashboard's code reads `prisma` from here: our database (its tables are in public, migration
// 20261218220000_tender_executive), one client with the rest of the app.
export { db as prisma } from "@/lib/db";

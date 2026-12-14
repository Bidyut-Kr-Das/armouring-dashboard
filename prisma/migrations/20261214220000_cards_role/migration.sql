-- Cards role (Puja, 14-Dec-26): view and download the Poly Park production cards only, no edit (first user: Jayanta Ghosh).
-- The list is lib/access/roles.ts ROLE_KEYS (tests/dist/access.test.ts keeps the two the same).
ALTER TABLE "users" DROP CONSTRAINT IF EXISTS "users_role_check";
ALTER TABLE "users" ADD CONSTRAINT "users_role_check" CHECK ("role" IN ('admin', 'director', 'costing', 'quotation', 'technical', 'tender', 'enquiry', 'it', 'asset', 'projects', 'accounts', 'audit', 'cards', 'viewer', 'planner', 'plant', 'operator', 'inspection'));

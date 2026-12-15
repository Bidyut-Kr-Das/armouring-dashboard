-- User role (Puja, 15-Dec-26): a normal user, between viewer (read only) and admin; for now set in the database only.
-- First right: the editable cells of the Enquiries list. The list is lib/access/roles.ts ROLE_KEYS (tests/dist/access.test.ts keeps the two the same).
-- 'capgoods' is kept: the live database has it from 20261214230000_capgoods_role (another branch, not on main yet).
ALTER TABLE "users" DROP CONSTRAINT IF EXISTS "users_role_check";
ALTER TABLE "users" ADD CONSTRAINT "users_role_check" CHECK ("role" IN ('admin', 'director', 'costing', 'quotation', 'technical', 'tender', 'enquiry', 'it', 'asset', 'projects', 'accounts', 'audit', 'cards', 'capgoods', 'user', 'viewer', 'planner', 'plant', 'operator', 'inspection'));

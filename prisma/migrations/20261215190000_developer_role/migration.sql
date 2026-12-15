-- Developer role (Puja, 15-Dec-26): the old 'it' role renamed; developers code the app and have every right, as the admin.
UPDATE "users" SET "role" = 'developer' WHERE "role" = 'it';
ALTER TABLE "users" DROP CONSTRAINT IF EXISTS "users_role_check";
ALTER TABLE "users" ADD CONSTRAINT "users_role_check" CHECK ("role" IN ('admin', 'director', 'costing', 'quotation', 'technical', 'tender', 'enquiry', 'developer', 'asset', 'projects', 'accounts', 'audit', 'cards', 'capgoods', 'user', 'viewer', 'planner', 'plant', 'operator', 'inspection'));

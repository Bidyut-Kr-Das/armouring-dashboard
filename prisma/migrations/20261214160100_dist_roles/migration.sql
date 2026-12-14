-- Distribution Projects roles (guide section 6, MD mail 14-Dec-26): projects (HOD / follow-up owner), accounts, audit.
-- The list is lib/access/roles.ts ROLE_KEYS (tests/dist/access.test.ts keeps the two the same); 'asset' was in the code
-- but in no earlier migration.
ALTER TABLE "users" DROP CONSTRAINT IF EXISTS "users_role_check";
ALTER TABLE "users" ADD CONSTRAINT "users_role_check" CHECK ("role" IN ('admin', 'director', 'costing', 'quotation', 'technical', 'tender', 'enquiry', 'it', 'asset', 'projects', 'accounts', 'audit', 'viewer', 'planner', 'plant', 'operator', 'inspection'));

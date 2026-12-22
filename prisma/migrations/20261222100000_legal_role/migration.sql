-- Legal role (user, 22-Dec-26): Legal staff open and change Legal and nothing else. The admin starts with Legal too
-- (lib/access/pages.ts ROLE_PAGES), so every admin gets write on /legal; developers have every page. Additive, never lowers.
ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'legal';
INSERT INTO "page_access" ("user_id", "page", "write", "updated_by")
SELECT u."id", '/legal', true, 'migration' FROM "users" u WHERE u."role" = 'admin'
ON CONFLICT ("user_id", "page") DO UPDATE SET "write" = true;

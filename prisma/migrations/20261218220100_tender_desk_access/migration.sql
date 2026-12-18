-- 0 Marketing > Tender desk (user, 18-Dec-26: the tender executive dashboard moved here). Write for every admin and every
-- tender user (lib/access/pages.ts ROLE_PAGES); read for whoever already reads the Marketing desk. Additive, never lowers.
INSERT INTO "page_access" ("user_id", "page", "write", "updated_by")
SELECT u."id", '/tender-desk', true, 'migration' FROM "users" u WHERE u."role" IN ('admin', 'tender')
ON CONFLICT ("user_id", "page") DO UPDATE SET "write" = true;
INSERT INTO "page_access" ("user_id", "page", "write", "updated_by")
SELECT a."user_id", '/tender-desk', false, 'migration' FROM "page_access" a WHERE a."page" = '/marketing'
ON CONFLICT ("user_id", "page") DO NOTHING;

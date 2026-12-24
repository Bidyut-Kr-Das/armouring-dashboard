-- 10 Sales (user, 23-Dec-26): Supply history moved here from Masters. Whoever has Masters gets Sales at the same level, so nobody
-- loses the page. Developers need no rows. Additive, never lowers.
INSERT INTO "page_access" ("user_id", "page", "write", "updated_by")
SELECT a."user_id", '/sales', a."write", 'migration' FROM "page_access" a WHERE a."page" = '/masters'
ON CONFLICT ("user_id", "page") DO NOTHING;

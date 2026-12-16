-- Rate chart moved under 9 Dispatch instruction > Logistics (user, 16-Dec-26): it is now part of the /logistics page, so a
-- grant on the old /rate-chart page becomes one on /logistics (write kept, never lowered), then the old key goes.
INSERT INTO "page_access" ("user_id", "page", "write", "updated_by")
SELECT "user_id", '/logistics', "write", 'migration' FROM "page_access" WHERE "page" = '/rate-chart'
ON CONFLICT ("user_id", "page") DO UPDATE SET "write" = "page_access"."write" OR EXCLUDED."write";
DELETE FROM "page_access" WHERE "page" = '/rate-chart';

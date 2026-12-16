-- The admin keeps every work page (user, 16-Dec-26: super user): the new 0 Purchase and 0 Logistics > Rate chart pages are
-- granted, with write, to every admin (lib/access/pages.ts ROLE_PAGES admin). Developers need no rows. Additive.
INSERT INTO "page_access" ("user_id", "page", "write", "updated_by")
SELECT u."id", p.page, true, 'migration'
FROM "users" u CROSS JOIN (VALUES ('/purchase'), ('/rate-chart')) AS p(page)
WHERE u."role" = 'admin'
ON CONFLICT ("user_id", "page") DO UPDATE SET "write" = true;

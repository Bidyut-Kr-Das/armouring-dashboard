-- The WhatsApp log page is for admins only (user, 16-Dec-26); developers need no rows.
INSERT INTO "page_access" ("user_id", "page", "write", "updated_by")
SELECT "id", '/admin/whatsapp', true, 'migration' FROM "users" WHERE "role" = 'admin' ON CONFLICT DO NOTHING;

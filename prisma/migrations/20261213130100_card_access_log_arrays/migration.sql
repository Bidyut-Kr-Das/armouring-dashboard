-- Prisma lists are never null: the first entry of a person stores an empty "before".
UPDATE "card_access_log" SET "old_parts" = '{}' WHERE "old_parts" IS NULL;
UPDATE "card_access_log" SET "new_parts" = '{}' WHERE "new_parts" IS NULL;
ALTER TABLE "card_access_log" ALTER COLUMN "old_parts" SET DEFAULT '{}', ALTER COLUMN "old_parts" SET NOT NULL;
ALTER TABLE "card_access_log" ALTER COLUMN "new_parts" SET DEFAULT '{}', ALTER COLUMN "new_parts" SET NOT NULL;

-- Password reset by a developer (user, 22-Dec-26): the person signs in with a temporary password and must set their own.
ALTER TABLE "users" ADD COLUMN "must_set_password" BOOLEAN NOT NULL DEFAULT false;

-- Mobile number sign-in (user, 21-Dec-26): a person's mobile, a WhatsApp code to set the password, and "sign out everywhere".
ALTER TABLE "users" ADD COLUMN "mobile" TEXT;
ALTER TABLE "users" ADD COLUMN "mobile_password_hash" TEXT;
ALTER TABLE "users" ADD COLUMN "signed_out_at" TIMESTAMPTZ;
CREATE UNIQUE INDEX "users_mobile_key" ON "users"("mobile");

CREATE TABLE "user_login_code" (
  "id" SERIAL PRIMARY KEY,
  "user_id" TEXT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "code_hash" TEXT NOT NULL,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "expires_at" TIMESTAMPTZ(3) NOT NULL,
  "used_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT now()
);
CREATE INDEX "user_login_code_user_id_idx" ON "user_login_code"("user_id");

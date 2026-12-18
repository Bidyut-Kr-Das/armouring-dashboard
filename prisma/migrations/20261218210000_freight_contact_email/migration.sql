-- Freight auction: an email beside each transporter contact (user, 18-Dec-26).
ALTER TABLE "fd_contact" ADD COLUMN "email" TEXT NOT NULL DEFAULT '';

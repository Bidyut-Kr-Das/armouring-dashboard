-- Freight auction (user, 17-Dec-26): every detail of the requisition for the transporter, a remark with each rate, and who at Laser wrote a rate.
ALTER TABLE "fd_load"
  ADD COLUMN "loading_address" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "urgency" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "drum_size" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "weight_per_drum" TEXT NOT NULL DEFAULT '';

ALTER TABLE "fd_bid"
  ADD COLUMN "remark" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "entered_by" TEXT NOT NULL DEFAULT '';

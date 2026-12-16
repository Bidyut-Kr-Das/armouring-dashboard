-- Transporter delivery log (user, 16-Dec-26; docs/delivery-log-merge-plan.md): DI, invoice, FO and transporter tables, and the
-- deliveries that point to them by nullable FKs, with their change log. Additive only: six new tables.
CREATE TABLE "dispatch_instructions" (
    "di_no" TEXT NOT NULL,
    "di_date" DATE,
    "contract_no" TEXT,
    "contract_slno" INTEGER,
    "mc_no" TEXT,
    "seen_only" BOOLEAN NOT NULL DEFAULT true,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "dispatch_instructions_pkey" PRIMARY KEY ("di_no")
);

CREATE TABLE "invoices" (
    "invoice_no" TEXT NOT NULL,
    "invoice_date" DATE,
    "di_no" TEXT,
    "contract_no" TEXT,
    "seen_only" BOOLEAN NOT NULL DEFAULT true,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "invoices_pkey" PRIMARY KEY ("invoice_no")
);

CREATE TABLE "freight_orders" (
    "fo_no" TEXT NOT NULL,
    "seen_only" BOOLEAN NOT NULL DEFAULT true,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "freight_orders_pkey" PRIMARY KEY ("fo_no")
);

CREATE TABLE "transporters" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    CONSTRAINT "transporters_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "deliveries" (
    "id" BIGSERIAL NOT NULL,
    "invoice_no" TEXT,
    "di_no" TEXT,
    "fo_no" TEXT,
    "transporter_id" INTEGER,
    "invoice_date" DATE,
    "buyer_name" TEXT,
    "item_name" TEXT,
    "drums" INTEGER,
    "truck_no" TEXT,
    "driver_phone" TEXT,
    "lr_no" TEXT,
    "to_place" TEXT,
    "address" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "vehicle_reached_on" DATE,
    "delivered_on" DATE,
    "remarks" TEXT,
    "delivery_remarks" TEXT,
    "store_remarks" TEXT,
    "store_other" TEXT,
    "synced_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "deliveries_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "delivery_changes" (
    "id" BIGSERIAL NOT NULL,
    "delivery_id" BIGINT NOT NULL,
    "user_id" TEXT,
    "field" TEXT NOT NULL,
    "old_value" TEXT,
    "new_value" TEXT,
    "at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "delivery_changes_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "dispatch_instructions_contract_no_idx" ON "dispatch_instructions"("contract_no");
CREATE INDEX "invoices_di_no_idx" ON "invoices"("di_no");
CREATE UNIQUE INDEX "transporters_name_key" ON "transporters"("name");
CREATE INDEX "deliveries_invoice_no_idx" ON "deliveries"("invoice_no");
CREATE INDEX "deliveries_di_no_idx" ON "deliveries"("di_no");
CREATE INDEX "deliveries_fo_no_idx" ON "deliveries"("fo_no");
CREATE INDEX "deliveries_transporter_id_idx" ON "deliveries"("transporter_id");
CREATE INDEX "deliveries_status_idx" ON "deliveries"("status");
CREATE INDEX "delivery_changes_delivery_id_idx" ON "delivery_changes"("delivery_id");
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_di_no_fkey" FOREIGN KEY ("di_no") REFERENCES "dispatch_instructions"("di_no") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_invoice_no_fkey" FOREIGN KEY ("invoice_no") REFERENCES "invoices"("invoice_no") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_di_no_fkey" FOREIGN KEY ("di_no") REFERENCES "dispatch_instructions"("di_no") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_fo_no_fkey" FOREIGN KEY ("fo_no") REFERENCES "freight_orders"("fo_no") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_transporter_id_fkey" FOREIGN KEY ("transporter_id") REFERENCES "transporters"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "delivery_changes" ADD CONSTRAINT "delivery_changes_delivery_id_fkey" FOREIGN KEY ("delivery_id") REFERENCES "deliveries"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "delivery_changes" ADD CONSTRAINT "delivery_changes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_status_check" CHECK ("status" IN ('pending', 'delivered'));

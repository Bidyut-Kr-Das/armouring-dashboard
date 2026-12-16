-- Freight auction (user, 16-Dec-26): truck loads from the truck requirement sheet, reverse auctions, transporter bids, allotments,
-- FO and truck numbers (lib/freight, /logistics/auction, /transporter). Additive only: new fd_ tables.
-- CreateTable
CREATE TABLE "fd_transporter" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "trusted" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "routes" TEXT NOT NULL DEFAULT '',
    "truck_types" TEXT NOT NULL DEFAULT '',
    "remarks" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "fd_transporter_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fd_contact" (
    "id" SERIAL NOT NULL,
    "transporter_id" INTEGER NOT NULL,
    "name" TEXT NOT NULL DEFAULT '',
    "mobile" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "fd_contact_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fd_login_code" (
    "id" SERIAL NOT NULL,
    "contact_id" INTEGER NOT NULL,
    "code_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "used_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fd_login_code_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fd_session" (
    "token_hash" TEXT NOT NULL,
    "contact_id" INTEGER NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "fd_session_pkey" PRIMARY KEY ("token_hash")
);

-- CreateTable
CREATE TABLE "fd_load" (
    "id" SERIAL NOT NULL,
    "req_no" TEXT NOT NULL,
    "company" TEXT NOT NULL,
    "company_code" TEXT NOT NULL,
    "party" TEXT NOT NULL DEFAULT '',
    "loading" TEXT NOT NULL,
    "unloading" TEXT NOT NULL,
    "unloading_address" TEXT NOT NULL DEFAULT '',
    "item" TEXT NOT NULL DEFAULT '',
    "truck_type" TEXT NOT NULL,
    "trucks_needed" INTEGER NOT NULL,
    "weight_mt" TEXT NOT NULL DEFAULT '',
    "drums" TEXT NOT NULL DEFAULT '',
    "drum_type" TEXT NOT NULL DEFAULT '',
    "dala_length" TEXT NOT NULL DEFAULT '',
    "required_date" TEXT NOT NULL DEFAULT '',
    "di_nos" TEXT NOT NULL DEFAULT '',
    "stage" TEXT NOT NULL DEFAULT 'NEW',
    "stage_reason" TEXT NOT NULL DEFAULT '',
    "closed_in_sheet" BOOLEAN NOT NULL DEFAULT false,
    "sheet_changed" BOOLEAN NOT NULL DEFAULT false,
    "sheet_hash" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fd_load_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fd_auction" (
    "id" SERIAL NOT NULL,
    "load_id" INTEGER NOT NULL,
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "ends_at" TIMESTAMPTZ(3) NOT NULL,
    "extension_count" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "end_reason" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "fd_auction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fd_invite" (
    "auction_id" INTEGER NOT NULL,
    "transporter_id" INTEGER NOT NULL,

    CONSTRAINT "fd_invite_pkey" PRIMARY KEY ("auction_id","transporter_id")
);

-- CreateTable
CREATE TABLE "fd_bid" (
    "id" SERIAL NOT NULL,
    "auction_id" INTEGER NOT NULL,
    "transporter_id" INTEGER NOT NULL,
    "contact_id" INTEGER NOT NULL,
    "rate" INTEGER NOT NULL,
    "trucks" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "voided_at" TIMESTAMPTZ(3),
    "void_reason" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "fd_bid_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fd_allotment" (
    "id" SERIAL NOT NULL,
    "load_id" INTEGER NOT NULL,
    "transporter_id" INTEGER NOT NULL,
    "trucks" INTEGER NOT NULL,
    "rate" INTEGER NOT NULL,
    "reason" TEXT NOT NULL DEFAULT '',
    "confirmed_by" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cancelled_at" TIMESTAMPTZ(3),
    "fo_id" INTEGER,

    CONSTRAINT "fd_allotment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fd_fo" (
    "id" SERIAL NOT NULL,
    "company_code" TEXT NOT NULL,
    "fo_no" TEXT NOT NULL,
    "transporter_id" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fd_fo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fd_truck" (
    "id" SERIAL NOT NULL,
    "allotment_id" INTEGER NOT NULL,
    "truck_no" TEXT NOT NULL,
    "driver_mobile" TEXT NOT NULL,
    "entered_by" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fd_truck_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fd_audit" (
    "id" SERIAL NOT NULL,
    "actor" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "req_no" TEXT NOT NULL DEFAULT '',
    "detail" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fd_audit_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "fd_transporter_name_key" ON "fd_transporter"("name");

-- CreateIndex
CREATE UNIQUE INDEX "fd_contact_mobile_key" ON "fd_contact"("mobile");

-- CreateIndex
CREATE INDEX "fd_contact_transporter_id_idx" ON "fd_contact"("transporter_id");

-- CreateIndex
CREATE INDEX "fd_login_code_contact_id_created_at_idx" ON "fd_login_code"("contact_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "fd_load_req_no_key" ON "fd_load"("req_no");

-- CreateIndex
CREATE INDEX "fd_load_stage_idx" ON "fd_load"("stage");

-- CreateIndex
CREATE INDEX "fd_auction_load_id_idx" ON "fd_auction"("load_id");

-- CreateIndex
CREATE INDEX "fd_auction_status_ends_at_idx" ON "fd_auction"("status", "ends_at");

-- CreateIndex
CREATE INDEX "fd_bid_auction_id_idx" ON "fd_bid"("auction_id");

-- CreateIndex
CREATE INDEX "fd_allotment_load_id_idx" ON "fd_allotment"("load_id");

-- CreateIndex
CREATE UNIQUE INDEX "fd_fo_company_code_fo_no_key" ON "fd_fo"("company_code", "fo_no");

-- CreateIndex
CREATE UNIQUE INDEX "fd_truck_allotment_id_truck_no_key" ON "fd_truck"("allotment_id", "truck_no");

-- CreateIndex
CREATE INDEX "fd_audit_req_no_idx" ON "fd_audit"("req_no");

-- CreateIndex
CREATE INDEX "fd_audit_created_at_idx" ON "fd_audit"("created_at");

-- AddForeignKey
ALTER TABLE "fd_contact" ADD CONSTRAINT "fd_contact_transporter_id_fkey" FOREIGN KEY ("transporter_id") REFERENCES "fd_transporter"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fd_login_code" ADD CONSTRAINT "fd_login_code_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "fd_contact"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fd_session" ADD CONSTRAINT "fd_session_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "fd_contact"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fd_auction" ADD CONSTRAINT "fd_auction_load_id_fkey" FOREIGN KEY ("load_id") REFERENCES "fd_load"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fd_invite" ADD CONSTRAINT "fd_invite_auction_id_fkey" FOREIGN KEY ("auction_id") REFERENCES "fd_auction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fd_invite" ADD CONSTRAINT "fd_invite_transporter_id_fkey" FOREIGN KEY ("transporter_id") REFERENCES "fd_transporter"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fd_bid" ADD CONSTRAINT "fd_bid_auction_id_fkey" FOREIGN KEY ("auction_id") REFERENCES "fd_auction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fd_bid" ADD CONSTRAINT "fd_bid_transporter_id_fkey" FOREIGN KEY ("transporter_id") REFERENCES "fd_transporter"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fd_allotment" ADD CONSTRAINT "fd_allotment_load_id_fkey" FOREIGN KEY ("load_id") REFERENCES "fd_load"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fd_allotment" ADD CONSTRAINT "fd_allotment_transporter_id_fkey" FOREIGN KEY ("transporter_id") REFERENCES "fd_transporter"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fd_allotment" ADD CONSTRAINT "fd_allotment_fo_id_fkey" FOREIGN KEY ("fo_id") REFERENCES "fd_fo"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fd_truck" ADD CONSTRAINT "fd_truck_allotment_id_fkey" FOREIGN KEY ("allotment_id") REFERENCES "fd_allotment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


ALTER TABLE "fd_load" ADD CONSTRAINT "fd_load_stage_check" CHECK ("stage" IN ('NEW', 'LIVE', 'ALLOTMENT', 'FO_TRUCK', 'DONE', 'CANCELLED'));
ALTER TABLE "fd_load" ADD CONSTRAINT "fd_load_trucks_check" CHECK ("trucks_needed" > 0);
ALTER TABLE "fd_auction" ADD CONSTRAINT "fd_auction_status_check" CHECK ("status" IN ('OPEN', 'CLOSED', 'CANCELLED'));
ALTER TABLE "fd_bid" ADD CONSTRAINT "fd_bid_positive_check" CHECK ("rate" > 0 AND "trucks" > 0);
-- A load has at most one open auction.
CREATE UNIQUE INDEX "fd_auction_one_open" ON "fd_auction"("load_id") WHERE "status" = 'OPEN';

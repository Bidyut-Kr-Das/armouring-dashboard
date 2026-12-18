-- The relation of a party to its contact numbers and emails, kept in the database (user, 18-Dec-26), as the lookup table of the GMD quotation
-- dashboard keeps its masters (type, value, active): one row per party name, one row per contact of a party. Filled by lib/tender/party-contacts.ts
-- from what is typed on the party's enquiries and from the WhatsApp contact master (master_contact); the enquiry list reads these tables.
-- party_name: every party name as an enquiry writes it -> its key (the name cleaned: lib/tables/utility.ts UTIL_KEY), so the ways one party is written share a key.
CREATE TABLE "party_name" (
    "party_name" TEXT NOT NULL,
    "party_key" TEXT NOT NULL,
    CONSTRAINT "party_name_pkey" PRIMARY KEY ("party_name")
);
CREATE INDEX "party_name_party_key_idx" ON "party_name" ("party_key");

-- kind: PHONE or EMAIL. norm: what makes two the same (a number's last ten digits, the email in lower case). value: as shown. label: the person, when known.
-- is_active false: a wrong number or email switched off; it stays off, the refresh never brings it back. last_seen: the newest enquiry that has it.
CREATE TABLE "party_contact" (
    "party_key" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "norm" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "label" TEXT,
    "source" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "last_seen" DATE,
    CONSTRAINT "party_contact_pkey" PRIMARY KEY ("party_key", "kind", "norm"),
    CONSTRAINT "party_contact_kind_check" CHECK ("kind" IN ('PHONE', 'EMAIL')),
    CONSTRAINT "party_contact_source_check" CHECK ("source" IN ('enquiry', 'whatsapp'))
);

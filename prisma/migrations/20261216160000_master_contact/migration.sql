-- WhatsApp contacts by party, from the LASER, GMD - Water and OTHER PARTIES tabs of the party contact sheet (lib/master/contacts.ts).
-- whatsapp_no: digits with country code, e.g. 919876543210. match_status: how sure the party match is; Verify = check before messaging.
CREATE TABLE "master_contact" (
    "whatsapp_no" TEXT NOT NULL,
    "party_company" TEXT,
    "contact_name" TEXT NOT NULL,
    "relation" TEXT NOT NULL,
    "match_status" TEXT,
    CONSTRAINT "master_contact_pkey" PRIMARY KEY ("whatsapp_no"),
    CONSTRAINT "master_contact_relation_check" CHECK ("relation" IN ('LASER', 'GMD', 'OTHER')),
    CONSTRAINT "master_contact_match_status_check" CHECK ("match_status" IN ('Confirmed', 'Likely', 'Verify'))
);

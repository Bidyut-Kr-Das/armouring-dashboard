-- What the AI read in a type test report (lib/tender/standard/type-test-read.ts; user, 17-Dec-26): the date(s) of test and any special
-- construction the report names, each with the report's own words and page. file: the report's web link, or its path under the office
-- server's "Updated TTR" folder (the Type Test ledger's "Certificate file"). A row = the report was read; a null = the report does not say.
CREATE TABLE "type_test_detail" (
    "file" TEXT NOT NULL,
    "test_from" DATE,
    "test_to" DATE,
    "test_date_words" TEXT,
    "test_date_page" INTEGER,
    "special_construction" TEXT,
    "special_words" TEXT,
    "special_page" INTEGER,
    "model" TEXT NOT NULL,
    "read_at" TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
    CONSTRAINT "type_test_detail_pkey" PRIMARY KEY ("file"),
    CONSTRAINT "type_test_detail_dates_check" CHECK ("test_from" <= "test_to" AND ("test_from" IS NULL) = ("test_to" IS NULL))
);

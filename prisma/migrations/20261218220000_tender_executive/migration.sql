-- Tender executive dashboard tables (Stage 0, tender desk), ported as-is into public (user, 18-Dec-26). Add-only: no armouring table is touched.
-- Its enums are String + CHECK here (house rule: no enums but Role).

-- CreateTable
CREATE TABLE "activity_logs" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "userName" TEXT,
    "userEmail" TEXT,
    "referenceNo" TEXT,
    "action" TEXT NOT NULL,
    "tableName" TEXT NOT NULL,
    "recordId" TEXT,
    "details" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "activity_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Tender" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "slNo" INTEGER NOT NULL,
    "docketNo" TEXT NOT NULL,
    "tenderFor" TEXT NOT NULL,
    "typeOfTender" TEXT NOT NULL,
    "Tender No / NIT No with Date" TEXT NOT NULL,
    "Name of Work / Item Description" TEXT,
    "Total Quantity in Meter" DOUBLE PRECISION,
    "Name of the Client" TEXT NOT NULL,
    "Last Date of Submission" TIMESTAMP(3),
    "Tender Opening Date" TIMESTAMP(3),
    "Cost of Tender / Tender Fee (In Rs)" DOUBLE PRECISION,
    "EMD Amount (In Rs)" DOUBLE PRECISION,
    "Estimated Cost (In Rs)" DOUBLE PRECISION,
    "Bid Validity (in Days)" INTEGER,
    "Contract Period in Days" INTEGER,
    "Management Decision" TEXT NOT NULL,
    "Participated" BOOLEAN NOT NULL,
    "Tender Prepare By" TEXT NOT NULL,
    "Current Status" TEXT NOT NULL,
    "Tender Submitted Date" TIMESTAMP(3),
    "Reverse Auction Applicable" BOOLEAN,
    "Reverse Auction Date" TIMESTAMP(3),
    "EMD Payment Through BG / NEFT" TEXT,
    "BG No / UTR No" TEXT,
    "EMD Validity" TIMESTAMP(3),
    "LOI / PO No & Date" TEXT,
    "Remarks" TEXT,
    "Bid Validity Expired" BOOLEAN NOT NULL,
    "Diff % from L1" DOUBLE PRECISION,
    "Diff % from L2" DOUBLE PRECISION,
    "Reason" TEXT,
    "Final Remarks" TEXT,
    "attachmentUrl" TEXT,
    "tenderUpdateStatus" TEXT NOT NULL DEFAULT 'OPEN',
    "nextAction" TEXT,
    "diffL1ManuallyEdited" BOOLEAN NOT NULL DEFAULT false,
    "diffL2ManuallyEdited" BOOLEAN NOT NULL DEFAULT false,
    "cva" TEXT,
    "quotationNo" TEXT,
    "rawMaterials" TEXT,

    CONSTRAINT "Tender_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "files" (
    "id" SERIAL NOT NULL,
    "fileName" TEXT NOT NULL,
    "filePath" TEXT,
    "fileType" TEXT,
    "fileSize" INTEGER,
    "uploadedBy" TEXT,
    "status" TEXT,
    "totalCount" INTEGER DEFAULT 0,
    "excludedCount" INTEGER DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "files_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "column_mappings" (
    "id" SERIAL NOT NULL,
    "excelHeader" TEXT NOT NULL,
    "dbField" TEXT NOT NULL,
    "displayName" TEXT,
    "status" TEXT NOT NULL DEFAULT 'active',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "column_mappings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "column_groups" (
    "id" SERIAL NOT NULL,
    "label" TEXT NOT NULL,
    "separator" TEXT NOT NULL DEFAULT ' @ ',
    "fields" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "column_groups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "column_indices" (
    "id" SERIAL NOT NULL,
    "columnName" TEXT NOT NULL,
    "displayOrder" INTEGER NOT NULL,
    "displayName" TEXT,
    "visible" BOOLEAN NOT NULL DEFAULT true,
    "width" INTEGER,
    "frozen" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'active',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "column_indices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExlusionKeywords" (
    "id" SERIAL NOT NULL,
    "category" TEXT NOT NULL,
    "keywords" TEXT DEFAULT 'cable',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ExlusionKeywords_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "associations" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "associations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tender_associations" (
    "id" SERIAL NOT NULL,
    "tenderMergedId" INTEGER,
    "associationId" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tender_associations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reportings" (
    "id" SERIAL NOT NULL,
    "tenderMergedId" INTEGER,
    "officer" TEXT NOT NULL,
    "address" TEXT,
    "quantity" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "reportings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tender_status_table" (
    "id" SERIAL NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "state" TEXT,
    "website" TEXT,
    "type" TEXT NOT NULL DEFAULT 'GEM',
    "userId" TEXT,
    "password" TEXT,
    "mobileNo" TEXT,
    "profilePassword" TEXT,
    "dscName" TEXT,
    "dscPassword" TEXT,

    CONSTRAINT "tender_status_table_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "evaluations" (
    "id" SERIAL NOT NULL,
    "tenderMergedId" INTEGER,
    "sellerName" TEXT NOT NULL,
    "offeredItem" TEXT,
    "totalPrice" TEXT,
    "rank" TEXT,
    "status" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "evaluations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_feedback" (
    "id" TEXT NOT NULL,
    "tenderId" INTEGER NOT NULL,
    "tenderType" TEXT NOT NULL,
    "briefText" TEXT NOT NULL,
    "originalAi" TEXT NOT NULL,
    "correctedAi" TEXT NOT NULL,
    "feedbackReason" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ai_feedback_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "utility_mappings" (
    "id" SERIAL NOT NULL,
    "organization" TEXT NOT NULL,
    "website" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "utility_mappings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CostingSheetDetails" (
    "id" SERIAL NOT NULL,
    "itemCode" TEXT NOT NULL,
    "itemSchedule" TEXT,
    "proposedErpItemName" TEXT,
    "proposedErpQuantity" TEXT,
    "priceOfFullQuantity" TEXT,
    "cva" TEXT,
    "location" TEXT,
    "bomType" TEXT,
    "bomCode" TEXT,
    "ourRank" TEXT,
    "ourValue" TEXT,
    "nameOfRank1" TEXT,
    "valueOfRank1" TEXT,
    "differenceBetweenRank1" TEXT,
    "nameOfRank2" TEXT,
    "valueOfRank2" TEXT,
    "differenceBetweenRank2" TEXT,
    "tenderMergedId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CostingSheetDetails_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tender_files" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "extension" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "parseStatus" TEXT,
    "parseResult" JSONB,
    "parseError" TEXT,
    "tenderMergedId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tender_files_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "supply_docs" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "saleBillNumber" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "extension" TEXT NOT NULL,
    "filePath" TEXT NOT NULL,
    "fileSize" INTEGER,
    "lastModified" TIMESTAMP(3),

    CONSTRAINT "supply_docs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Items" (
    "id" SERIAL NOT NULL,
    "itemcode" TEXT NOT NULL,
    "itemName" TEXT NOT NULL,
    "itemSchedule" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tender_merged" (
    "id" SERIAL NOT NULL,
    "tenderType" TEXT NOT NULL,
    "originalId" INTEGER,
    "referenceNo" TEXT NOT NULL,
    "tenderBrief" TEXT,
    "deadline" TIMESTAMP(3),
    "previousDeadline" TIMESTAMP(3),
    "location" TEXT,
    "organization" TEXT,
    "documentFees" TEXT,
    "emd" TEXT DEFAULT '0',
    "msmeExemption" TEXT,
    "startupExemption" TEXT,
    "quantity" TEXT,
    "checklist" TEXT,
    "t247Id" TEXT,
    "scrapedDate" TEXT,
    "source" TEXT,
    "assignedTo" TEXT,
    "markedStatus" TEXT,
    "sheetStatus" TEXT,
    "ready" TEXT,
    "searchKey" TEXT,
    "downloadLink" TEXT,
    "currency" TEXT,
    "excludedCategory" TEXT,
    "aiRelevanceValid" BOOLEAN,
    "aiRelevanceReason" TEXT,
    "tenderFileUrl" TEXT,
    "docketNo" TEXT,
    "attachmentUrl" TEXT,
    "remarks" TEXT,
    "app" TEXT NOT NULL DEFAULT 'NOT_DECIDED',
    "aps" TEXT NOT NULL DEFAULT 'NOT_DECIDED',
    "apm" TEXT NOT NULL DEFAULT 'NOT_DECIDED',
    "catalogueDone" TEXT NOT NULL DEFAULT 'NOT_DECIDED',
    "state" TEXT,
    "statusCategory" TEXT,
    "website" TEXT,
    "locationCount" INTEGER,
    "size" TEXT,
    "category" TEXT,
    "subCategory" TEXT,
    "slNo" INTEGER,
    "tenderFor" TEXT,
    "tenderOpeningDate" TIMESTAMP(3),
    "bidValidityDays" INTEGER,
    "contractPeriodDays" INTEGER,
    "participated" BOOLEAN,
    "currentStatus" TEXT DEFAULT 'NOT EVALUATED',
    "reverseAuctionApplicable" BOOLEAN,
    "reverseAuctionDate" TIMESTAMP(3),
    "reverseAuctionStartDate" TIMESTAMP(3),
    "reverseAuctionEndDate" TIMESTAMP(3),
    "reverseAuctionAutomationStatus" TEXT,
    "expectedRaDate" TEXT,
    "emdPaymentMode" TEXT,
    "bgNoUtrNo" TEXT,
    "bgDate" TEXT,
    "bgExpiryDate" TEXT,
    "claimDate" TEXT,
    "bgStatus" TEXT,
    "emdValidity" TIMESTAMP(3),
    "loiPoNoAndDate" TEXT,
    "bidValidityExpired" BOOLEAN,
    "price" TEXT,
    "diffPercentFromL1" DOUBLE PRECISION,
    "diffPercentFromL2" DOUBLE PRECISION,
    "reason" TEXT,
    "reasonForNotAPM" TEXT,
    "finalRemarks" TEXT,
    "tenderUpdateStatus" TEXT,
    "nextAction" TEXT,
    "diffL1ManuallyEdited" BOOLEAN,
    "diffL2ManuallyEdited" BOOLEAN,
    "cva" TEXT,
    "quotationNo" TEXT,
    "rawMaterials" TEXT,
    "value" TEXT DEFAULT '0',
    "bidOpeningDateTime" TEXT,
    "bidOfferValidity" TEXT,
    "ministryStateName" TEXT,
    "departmentName" TEXT,
    "officeName" TEXT,
    "minimumAverageAnnualTurnover" TEXT,
    "yearsOfPastExperience" TEXT,
    "oemAverageTurnover" TEXT,
    "contractPeriod" TEXT,
    "financialDocumentPriceBreakupRequired" TEXT,
    "similarCategory" TEXT,
    "pastExperienceSimilarServicesRequired" TEXT,
    "documentRequiredFromSeller" TEXT,
    "pastPerformance" TEXT,
    "bidToRaEnabled" TEXT,
    "raQualificationRule" TEXT,
    "boqTitle" TEXT,
    "boqSummary" TEXT,
    "bidDetails" TEXT,
    "comprehensiveMaintenanceChargesRequired" TEXT,
    "typeOfBid" TEXT,
    "technicalClarificationTimeAllowed" TEXT,
    "inspectionRequired" TEXT,
    "inspectionAgency" TEXT,
    "estimatedBidValue" TEXT,
    "evaluationMethod" TEXT,
    "advisoryBank" TEXT,
    "ePbgPercentage" TEXT,
    "ePbgDurationMonths" TEXT,
    "msePurchasePreference" TEXT,
    "miiPurchasePreference" TEXT,
    "consigneesReportingOfficer" TEXT,
    "mediationClause" TEXT,
    "arbitrationClause" TEXT,
    "itemCategory" TEXT,
    "totalQuantity" TEXT,
    "bidStatus" TEXT,
    "differenceBetweenRank1" TEXT,
    "nameOfRank1" TEXT,
    "valueOfRank1" TEXT,
    "differenceBetweenRank2" TEXT,
    "nameOfRank2" TEXT,
    "valueOfRank2" TEXT,
    "evaluationTableData" TEXT,
    "parseStatus" TEXT,
    "parseError" TEXT,
    "resultAutomationStatus" TEXT,
    "resultAutomationError" TEXT,
    "notificationStatus" TEXT,
    "beneficiaryBankDetails" TEXT,
    "issuingBank" TEXT,
    "ourRank" TEXT,
    "ourValue" TEXT,
    "itemWiseRankEnabled" BOOLEAN NOT NULL DEFAULT false,
    "proposedErpItemName" TEXT,
    "proposedErpQuantity" TEXT,
    "erpPartyName" TEXT,
    "contractNo" TEXT,
    "tmNo" TEXT,
    "typetest" TEXT,
    "competitors" TEXT,
    "agentReport" TEXT,
    "lifecycleStatus" TEXT,
    "lifecycleUpdatedAt" TIMESTAMP(3),
    "lifecycleError" TEXT,
    "applicableIndex" TEXT,
    "publishedDate" TIMESTAMP(3),
    "baseDate" TIMESTAMP(3),
    "buyerDetails" TEXT,
    "divisionOrDepartment" TEXT,
    "fileId" INTEGER NOT NULL,
    "tenderStatusId" INTEGER,
    "utilityMappingId" INTEGER,
    "deleteRequestedAt" TIMESTAMP(3),
    "deleteRequestedById" TEXT,
    "deleteReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tender_merged_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmdDetailsBG" (
    "id" VARCHAR(100) NOT NULL,
    "trantype" TEXT,
    "bankName" TEXT,
    "partyCode" TEXT,
    "partyName" TEXT,
    "staffName" TEXT,
    "bgNo" TEXT,
    "bgDate" TEXT,
    "bgAmtLocal" TEXT,
    "bgAmtFc" TEXT,
    "expiryDate" TEXT,
    "claimDate" TEXT,
    "remark" TEXT,
    "status" TEXT,
    "remarks" TEXT,
    "contactNo" TEXT,
    "contactEmailId" TEXT,
    "address" TEXT,
    "tenderNo1" TEXT,
    "tenderNo" TEXT,
    "tenderNo2" TEXT,
    "match" TEXT,
    "bgMatch" TEXT,
    "statusPriceAssDone" TEXT,
    "tmNo" TEXT,
    "docketNo" TEXT,
    "lastEmailSent" TEXT,
    "emailDraft" TEXT,
    "lastEmailSentAt" TIMESTAMP(3),
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmdDetailsBG_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "emd_details_cash" (
    "id" SERIAL NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "customerName" TEXT,
    "issueDt" TIMESTAMP(3),
    "emdAmt" TEXT,
    "permanent" TEXT,
    "tenderNo" TEXT,
    "chDdNo" TEXT,
    "acHolder" TEXT,
    "statusAsPerSujibDaAndOther" TEXT,
    "canBeRefunded" TEXT,
    "tmNo" TEXT,
    "rank" TEXT,
    "poIssueStatus" TEXT,
    "aocAwardOfContractStatus" TEXT,
    "refundableOrNot" TEXT,
    "statusRefundedPending" TEXT,
    "expectedRefundDateOrRefundedDate" TIMESTAMP(3),
    "statusOfTender" TEXT,
    "conditionsForRefund" TEXT,
    "remarks" TEXT,
    "certificateByParty" TEXT,
    "certificateByUtility" TEXT,
    "emailDraft" TEXT,
    "lastEmailSentAt" TIMESTAMP(3),
    "reason" TEXT,
    "contactEmailId" TEXT,

    CONSTRAINT "emd_details_cash_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "emd_merged" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "emdType" TEXT,
    "tenderNo" TEXT,
    "tmNo" TEXT,
    "remarks" TEXT,
    "contactEmailId" TEXT,
    "emailDraft" TEXT,
    "lastEmailSent" TEXT,
    "lastEmailSentAt" TIMESTAMP(3),
    "reason" TEXT,
    "contactNo" TEXT,
    "address" TEXT,
    "docketNo" TEXT,
    "bgNo" TEXT,
    "customerName" TEXT,
    "emdAmt" TEXT,
    "bgAmtLocal" TEXT,
    "bgAmtFc" TEXT,
    "issueDt" TIMESTAMP(3),
    "bgDate" TEXT,
    "expectedRefundDateOrRefundedDate" TIMESTAMP(3),
    "expiryDate" TEXT,
    "claimDate" TEXT,
    "trantype" TEXT,
    "bankName" TEXT,
    "partyCode" TEXT,
    "staffName" TEXT,
    "status" TEXT,
    "match" TEXT,
    "bgMatch" TEXT,
    "statusPriceAssDone" TEXT,
    "permanent" TEXT,
    "chDdNo" TEXT,
    "acHolder" TEXT,
    "statusAsPerSujibDaAndOther" TEXT,
    "canBeRefunded" TEXT,
    "rank" TEXT,
    "poIssueStatus" TEXT,
    "aocAwardOfContractStatus" TEXT,
    "refundableOrNot" TEXT,
    "statusRefundedPending" TEXT,
    "statusOfTender" TEXT,
    "conditionsForRefund" TEXT,
    "certificateByParty" TEXT,
    "certificateByUtility" TEXT,

    CONSTRAINT "emd_merged_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Bom" (
    "id" SERIAL NOT NULL,
    "itemCode" TEXT NOT NULL,
    "itemScheduleName" TEXT NOT NULL,
    "itemName" TEXT,
    "sheetTotalDiff" TEXT,
    "bomType" TEXT,
    "bomId" TEXT NOT NULL,
    "option2Diff" TEXT,
    "ccvSioplas" TEXT,
    "ccvSioplasDiff" TEXT,
    "cuTape" TEXT,
    "cuTapePlusMinus" TEXT,
    "cuTapeDiff" TEXT,
    "alCu" TEXT,
    "alCuPlusMinus" TEXT,
    "alCuDiff" TEXT,
    "alloy" TEXT,
    "alloyPlusMinus" TEXT,
    "alloyDiff" TEXT,
    "armour" TEXT,
    "armourPlusMinus" TEXT,
    "armourDiff" TEXT,
    "semicon" TEXT,
    "semiconPlusMinus" TEXT,
    "semiconDiff" TEXT,
    "insulation" TEXT,
    "insulationPlusMinus" TEXT,
    "insulationDiff" TEXT,
    "pvcInner" TEXT,
    "pvcInnerPlusMinus" TEXT,
    "pvcInnerDiff" TEXT,
    "pvcOuter" TEXT,
    "pvcOuterPlusMinus" TEXT,
    "pvcOuterDiff" TEXT,
    "pvcOuterInnerDiff" TEXT,
    "filler" TEXT,
    "fillerPlusMinus" TEXT,
    "fillerDiff" TEXT,
    "polyt" TEXT,
    "polytPlusMinus" TEXT,
    "polytDiff" TEXT,
    "rubberCottonTape" TEXT,
    "rubberCottonTapePlusMinus" TEXT,
    "rubberCottonTapeDiff" TEXT,
    "spclConstruction" TEXT,
    "spclConstructionPlusMinus" TEXT,
    "spclConstructionDiff" TEXT,
    "finalOutput" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Bom_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "type_tests" (
    "id" SERIAL NOT NULL,
    "itemCode" TEXT NOT NULL,
    "testCertificateNo" TEXT NOT NULL,
    "testCertificateUrl" TEXT,
    "lab" TEXT,
    "issuedAt" TIMESTAMP(3),
    "expiredAt" TIMESTAMP(3),
    "validity" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "type_tests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sop_responsibilities" (
    "id" SERIAL NOT NULL,
    "columnName" TEXT NOT NULL,
    "description" TEXT,
    "allocatedTo" TEXT,
    "email" TEXT,
    "dailyLog" TEXT,
    "date" DATE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "source" TEXT,
    "doneFromWhere" TEXT,
    "isManual" BOOLEAN NOT NULL DEFAULT false,
    "dailyLogEnabled" BOOLEAN NOT NULL DEFAULT true,
    "dateEnabled" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "sop_responsibilities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sop_daily_logs" (
    "id" SERIAL NOT NULL,
    "sopResponsibilityId" INTEGER NOT NULL,
    "date" DATE NOT NULL,
    "isChecked" BOOLEAN NOT NULL DEFAULT false,
    "checkedBy" TEXT,
    "checkedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sop_daily_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Railways" (
    "id" SERIAL NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "financialYear" TEXT,
    "railway" TEXT,
    "tenderNo" TEXT,
    "erpTenderNo" TEXT,
    "qtnNo" TEXT,
    "dueDate" TIMESTAMP(3),
    "erpItemSchedule" TEXT,
    "erpCode" TEXT,
    "item" TEXT,
    "qtyInKms" DOUBLE PRECISION,
    "participated" TEXT,
    "reverseAuction" TEXT,
    "bidOpened" TEXT,
    "reverseAuctionDone" TEXT,
    "comparativeAvailable" TEXT,
    "raAnnounced" TEXT,
    "raAnnouncedOnDate" TIMESTAMP(3),
    "expectedContractStatus" TEXT,

    CONSTRAINT "Railways_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "saved_filters" (
    "id" TEXT NOT NULL,
    "page" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "formula" TEXT NOT NULL,
    "userId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "saved_filters_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "_EmdMergedToTenderMerged" (
    "A" TEXT NOT NULL,
    "B" INTEGER NOT NULL,

    CONSTRAINT "_EmdMergedToTenderMerged_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE INDEX "activity_logs_createdAt_idx" ON "activity_logs"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Tender_Tender No / NIT No with Date_key" ON "Tender"("Tender No / NIT No with Date");

-- CreateIndex
CREATE INDEX "column_mappings_dbField_idx" ON "column_mappings"("dbField");

-- CreateIndex
CREATE UNIQUE INDEX "column_mappings_excelHeader_dbField_key" ON "column_mappings"("excelHeader", "dbField");

-- CreateIndex
CREATE UNIQUE INDEX "column_indices_columnName_key" ON "column_indices"("columnName");

-- CreateIndex
CREATE UNIQUE INDEX "ExlusionKeywords_category_key" ON "ExlusionKeywords"("category");

-- CreateIndex
CREATE UNIQUE INDEX "associations_email_key" ON "associations"("email");

-- CreateIndex
CREATE INDEX "tender_associations_tenderMergedId_idx" ON "tender_associations"("tenderMergedId");

-- CreateIndex
CREATE INDEX "tender_associations_associationId_idx" ON "tender_associations"("associationId");

-- CreateIndex
CREATE UNIQUE INDEX "tender_associations_tenderMergedId_associationId_key" ON "tender_associations"("tenderMergedId", "associationId");

-- CreateIndex
CREATE INDEX "reportings_tenderMergedId_idx" ON "reportings"("tenderMergedId");

-- CreateIndex
CREATE INDEX "evaluations_tenderMergedId_idx" ON "evaluations"("tenderMergedId");

-- CreateIndex
CREATE UNIQUE INDEX "ai_feedback_tenderId_tenderType_key" ON "ai_feedback"("tenderId", "tenderType");

-- CreateIndex
CREATE INDEX "tender_files_tenderMergedId_idx" ON "tender_files"("tenderMergedId");

-- CreateIndex
CREATE INDEX "supply_docs_saleBillNumber_idx" ON "supply_docs"("saleBillNumber");

-- CreateIndex
CREATE UNIQUE INDEX "Items_itemcode_key" ON "Items"("itemcode");

-- CreateIndex
CREATE UNIQUE INDEX "tender_merged_referenceNo_key" ON "tender_merged"("referenceNo");

-- CreateIndex
CREATE INDEX "tender_merged_fileId_idx" ON "tender_merged"("fileId");

-- CreateIndex
CREATE INDEX "tender_merged_tenderStatusId_idx" ON "tender_merged"("tenderStatusId");

-- CreateIndex
CREATE INDEX "tender_merged_utilityMappingId_idx" ON "tender_merged"("utilityMappingId");

-- CreateIndex
CREATE INDEX "tender_merged_lifecycleStatus_idx" ON "tender_merged"("lifecycleStatus");

-- CreateIndex
CREATE INDEX "emd_details_cash_customerName_idx" ON "emd_details_cash"("customerName");

-- CreateIndex
CREATE INDEX "emd_merged_docketNo_idx" ON "emd_merged"("docketNo");

-- CreateIndex
CREATE INDEX "emd_merged_tenderNo_idx" ON "emd_merged"("tenderNo");

-- CreateIndex
CREATE INDEX "emd_merged_tmNo_idx" ON "emd_merged"("tmNo");

-- CreateIndex
CREATE INDEX "emd_merged_customerName_idx" ON "emd_merged"("customerName");

-- CreateIndex
CREATE INDEX "emd_merged_emdType_idx" ON "emd_merged"("emdType");

-- CreateIndex
CREATE INDEX "emd_merged_bgNo_idx" ON "emd_merged"("bgNo");

-- CreateIndex
CREATE INDEX "Bom_itemName_idx" ON "Bom"("itemName");

-- CreateIndex
CREATE UNIQUE INDEX "Bom_itemCode_bomId_key" ON "Bom"("itemCode", "bomId");

-- CreateIndex
CREATE INDEX "type_tests_itemCode_idx" ON "type_tests"("itemCode");

-- CreateIndex
CREATE INDEX "type_tests_testCertificateNo_idx" ON "type_tests"("testCertificateNo");

-- CreateIndex
CREATE UNIQUE INDEX "type_tests_itemCode_testCertificateNo_key" ON "type_tests"("itemCode", "testCertificateNo");

-- CreateIndex
CREATE INDEX "sop_responsibilities_source_idx" ON "sop_responsibilities"("source");

-- CreateIndex
CREATE INDEX "sop_responsibilities_columnName_idx" ON "sop_responsibilities"("columnName");

-- CreateIndex
CREATE INDEX "sop_responsibilities_date_idx" ON "sop_responsibilities"("date");

-- CreateIndex
CREATE INDEX "sop_daily_logs_date_idx" ON "sop_daily_logs"("date");

-- CreateIndex
CREATE INDEX "sop_daily_logs_sopResponsibilityId_idx" ON "sop_daily_logs"("sopResponsibilityId");

-- CreateIndex
CREATE UNIQUE INDEX "sop_daily_logs_sopResponsibilityId_date_key" ON "sop_daily_logs"("sopResponsibilityId", "date");

-- CreateIndex
CREATE INDEX "Railways_tenderNo_idx" ON "Railways"("tenderNo");

-- CreateIndex
CREATE INDEX "saved_filters_page_userId_idx" ON "saved_filters"("page", "userId");

-- CreateIndex
CREATE INDEX "_EmdMergedToTenderMerged_B_index" ON "_EmdMergedToTenderMerged"("B");

-- AddForeignKey
ALTER TABLE "tender_associations" ADD CONSTRAINT "tender_associations_tenderMergedId_fkey" FOREIGN KEY ("tenderMergedId") REFERENCES "tender_merged"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tender_associations" ADD CONSTRAINT "tender_associations_associationId_fkey" FOREIGN KEY ("associationId") REFERENCES "associations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reportings" ADD CONSTRAINT "reportings_tenderMergedId_fkey" FOREIGN KEY ("tenderMergedId") REFERENCES "tender_merged"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evaluations" ADD CONSTRAINT "evaluations_tenderMergedId_fkey" FOREIGN KEY ("tenderMergedId") REFERENCES "tender_merged"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CostingSheetDetails" ADD CONSTRAINT "CostingSheetDetails_tenderMergedId_fkey" FOREIGN KEY ("tenderMergedId") REFERENCES "tender_merged"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tender_files" ADD CONSTRAINT "tender_files_tenderMergedId_fkey" FOREIGN KEY ("tenderMergedId") REFERENCES "tender_merged"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tender_merged" ADD CONSTRAINT "tender_merged_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "files"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tender_merged" ADD CONSTRAINT "tender_merged_tenderStatusId_fkey" FOREIGN KEY ("tenderStatusId") REFERENCES "tender_status_table"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tender_merged" ADD CONSTRAINT "tender_merged_utilityMappingId_fkey" FOREIGN KEY ("utilityMappingId") REFERENCES "utility_mappings"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sop_daily_logs" ADD CONSTRAINT "sop_daily_logs_sopResponsibilityId_fkey" FOREIGN KEY ("sopResponsibilityId") REFERENCES "sop_responsibilities"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_EmdMergedToTenderMerged" ADD CONSTRAINT "_EmdMergedToTenderMerged_A_fkey" FOREIGN KEY ("A") REFERENCES "emd_merged"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_EmdMergedToTenderMerged" ADD CONSTRAINT "_EmdMergedToTenderMerged_B_fkey" FOREIGN KEY ("B") REFERENCES "tender_merged"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Enum values
ALTER TABLE "Tender" ADD CONSTRAINT "Tender_tenderUpdateStatus_check" CHECK ("tenderUpdateStatus" IN ('OPEN', 'CLOSED'));
ALTER TABLE "Tender" ADD CONSTRAINT "Tender_nextAction_check" CHECK ("nextAction" IN ('UPDATE_FROM_AB_LETTER', 'BG_REFUND_LETTER_TO_BE_SENT', 'FOLLOW_UP_FOR_FINANCIAL_STATUS', 'REVERSE_AUCTION_PENDING', 'COUNTER_OFFER_YES', 'COUNTER_OFFER_NO', 'BID_VALIDITY_NOT_ACCEPTED'));
ALTER TABLE "tender_merged" ADD CONSTRAINT "tender_merged_tenderType_check" CHECK ("tenderType" IN ('GEM', 'NON_GEM'));
ALTER TABLE "tender_merged" ADD CONSTRAINT "tender_merged_app_check" CHECK ("app" IN ('YES', 'NO', 'NOT_DECIDED'));
ALTER TABLE "tender_merged" ADD CONSTRAINT "tender_merged_aps_check" CHECK ("aps" IN ('YES', 'NO', 'NOT_DECIDED'));
ALTER TABLE "tender_merged" ADD CONSTRAINT "tender_merged_apm_check" CHECK ("apm" IN ('YES', 'NO', 'NOT_DECIDED'));
ALTER TABLE "tender_merged" ADD CONSTRAINT "tender_merged_catalogueDone_check" CHECK ("catalogueDone" IN ('YES', 'NO', 'NOT_DECIDED'));
ALTER TABLE "tender_merged" ADD CONSTRAINT "tender_merged_statusCategory_check" CHECK ("statusCategory" IN ('AOC', 'FINANCIAL', 'TECHNICAL'));
ALTER TABLE "tender_merged" ADD CONSTRAINT "tender_merged_price_check" CHECK ("price" IN ('FIRM', 'VARIABLE'));
ALTER TABLE "tender_merged" ADD CONSTRAINT "tender_merged_tenderUpdateStatus_check" CHECK ("tenderUpdateStatus" IN ('OPEN', 'CLOSED'));
ALTER TABLE "tender_merged" ADD CONSTRAINT "tender_merged_nextAction_check" CHECK ("nextAction" IN ('UPDATE_FROM_AB_LETTER', 'BG_REFUND_LETTER_TO_BE_SENT', 'FOLLOW_UP_FOR_FINANCIAL_STATUS', 'REVERSE_AUCTION_PENDING', 'COUNTER_OFFER_YES', 'COUNTER_OFFER_NO', 'BID_VALIDITY_NOT_ACCEPTED'));
ALTER TABLE "emd_merged" ADD CONSTRAINT "emd_merged_emdType_check" CHECK ("emdType" IN ('CASH', 'BG'));
ALTER TABLE "type_tests" ADD CONSTRAINT "type_tests_lab_check" CHECK ("lab" IN ('CPRI', 'ERDA', 'NABL'));

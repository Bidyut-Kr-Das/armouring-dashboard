"use server";

import { auth } from "@/auth";
import { canWrite } from "@/lib/access/pages";
import { changed } from "@/lib/cached";
import { db } from "@/lib/db";
import { TENDER_DESK } from "@/lib/tender-desk/pages";
import {
  triggerReverseAuctionMail,
  updateBeneficiaryBankDetails,
  updateDocketNumber,
  updateReason,
  updateReasonForNotAPM,
  updateRemarks,
  updateStatusAndAction,
  updateTenderAssignmentsAction,
  updateTenderCategory,
  updateTenderDeadline,
  updateTenderDecision,
  updateTenderMergedBooleanField,
  updateTenderMergedDateField,
  updateTenderMergedStringField,
  updateTenderUtilityMapping,
} from "@/lib/tenderexec/actions/tender";

/** Plain text fields of tender_merged the tender desk's tables edit (updateTenderMergedStringField writes any field it is given). */
const TEXT = new Set([
  "applicableIndex", "contractNo", "quotationNo", "miiPurchasePreference", "location", "emdPaymentMode", "emd", "documentFees", "bgDate",
  "bgExpiryDate", "claimDate", "bgStatus", "bgNoUtrNo", "issuingBank", "ePbgDurationMonths", "ePbgPercentage", "expectedRaDate",
  "raQualificationRule", "currentStatus", "ourRank", "ourValue", "nameOfRank1", "valueOfRank1", "nameOfRank2", "valueOfRank2",
  "startupExemption", "minimumAverageAnnualTurnover", "oemAverageTurnover", "yearsOfPastExperience", "pastPerformance", "msmeExemption",
  "msePurchasePreference", "contractPeriod", "bidOfferValidity", "typeOfBid", "documentRequiredFromSeller", "technicalClarificationTimeAllowed",
  "mediationClause", "arbitrationClause", "price", "loiPoNoAndDate", "finalRemarks",
]);
const BOOLS = new Set(["bidValidityExpired", "itemWiseRankEnabled"]);
const DECISION = new Set(["app", "aps", "apm", "catalogueDone", "participated"]);

/** "YYYY-MM-DD[ HH:MM]" typed in India -> the instant, for the RA start / end. */
function istInstant(v: string): string | null {
  const m = /^(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}):(\d{2}))?$/.exec(v.trim());
  return m ? `${m[1]}T${m[2] ?? "00"}:${m[3] ?? "00"}:00+05:30` : null;
}

/** The reverse-auction mail (source fields.ts raWebhookData), after an RA change. */
async function raMail(id: number) {
  const t = await db.tenderMerged.findUnique({ where: { id }, include: { tenderAssociations: { include: { association: true }, orderBy: { id: "asc" } } } });
  if (!t) return;
  const first = t.tenderAssociations[0]?.association;
  await triggerReverseAuctionMail({
    tenderMergedId: id,
    organization: t.organization,
    docketNo: t.docketNo,
    referenceNo: t.referenceNo,
    reverseAuctionApplicable: t.raQualificationRule?.trim() ? true : t.reverseAuctionApplicable,
    reverseAuctionStartDate: t.reverseAuctionStartDate,
    reverseAuctionEndDate: t.reverseAuctionEndDate,
    associateName: first?.name ?? null,
    associateEmail: first?.email ?? null,
  });
}

async function save(id: number, column: string, value: string): Promise<string | null> {
  if (DECISION.has(column)) {
    await updateTenderDecision({ tenderMergedId: id, field: column as "app", value: value as "YES" });
    return null;
  }
  if (TEXT.has(column)) {
    const r = await updateTenderMergedStringField({ tenderMergedId: id, field: column, value });
    return r.ok ? null : (r.error ?? "Could not save.");
  }
  if (BOOLS.has(column)) {
    await updateTenderMergedBooleanField({ tenderMergedId: id, field: column, value: value === "true" });
    return null;
  }
  const t = await db.tenderMerged.findUnique({ where: { id }, select: { referenceNo: true, category: true, subCategory: true, tenderUpdateStatus: true, nextAction: true, reverseAuctionApplicable: true, raQualificationRule: true } });
  if (!t) return "This tender is no longer there.";
  switch (column) {
    case "docketNo":
      await updateDocketNumber({ tenderMergedId: id, docketNo: value });
      return null;
    case "remarks":
      await updateRemarks({ tenderMergedId: id, remarks: value });
      return null;
    case "reason":
      await updateReason({ tenderMergedId: id, reason: value });
      return null;
    case "reasonForNotAPM":
      await updateReasonForNotAPM({ tenderMergedId: id, reasonForNotAPM: value });
      return null;
    case "beneficiaryBankDetails":
      await updateBeneficiaryBankDetails({ tenderMergedId: id, beneficiaryBankDetails: value });
      return null;
    case "website":
      if (!value.trim()) return "Type the website.";
      await updateTenderUtilityMapping({ tenderMergedId: id, website: value });
      return null;
    case "deadline":
      await updateTenderDeadline({ tenderMergedId: id, date: value.trim() });
      return null;
    case "category":
    case "subCategory": {
      const category = column === "category" ? value : (t.category ?? "");
      // A new category drops a sub category it does not take; the action says which ones it does.
      const r = await updateTenderCategory({ referenceNo: t.referenceNo, category, subCategory: column === "subCategory" ? value : (t.subCategory ?? undefined) });
      return r.ok ? null : (r.error ?? "Could not save.");
    }
    case "assignedTo": {
      const a = await db.association.findFirst({ where: { name: value }, select: { id: true } });
      if (!a) return "Pick a person from the list.";
      await updateTenderAssignmentsAction({ tenderMergedId: id, associationIds: [a.id] });
      return null;
    }
    case "tenderUpdateStatus":
    case "nextAction":
    case "reverseAuctionApplicable": {
      // Status, next action and RA are written together (updateStatusAndAction).
      if (column === "reverseAuctionApplicable" && t.raQualificationRule?.trim()) return "Set by the RA qualification rule.";
      const ra = column === "reverseAuctionApplicable" ? (value === "" ? null : value === "true") : t.raQualificationRule?.trim() ? true : t.reverseAuctionApplicable;
      await updateStatusAndAction({
        tenderMergedId: id,
        tenderUpdateStatus: column === "tenderUpdateStatus" ? value || "OPEN" : t.tenderUpdateStatus || "OPEN",
        nextAction: column === "nextAction" ? value || null : t.nextAction,
        reverseAuctionApplicable: ra,
      });
      if (column === "reverseAuctionApplicable") await raMail(id);
      return null;
    }
    case "reverseAuctionStartDate":
    case "reverseAuctionEndDate": {
      const at = value.trim() ? istInstant(value) : null;
      if (value.trim() && !at) return "Type the date as YYYY-MM-DD HH:MM.";
      await updateTenderMergedDateField({ tenderMergedId: id, field: column, value: at });
      await raMail(id);
      return null;
    }
  }
  return "This column is not edited here.";
}

/**
 * One cell of a tender desk table (lib/tables/defs-tx-tenders.ts): the Tender Executive Dashboard's own actions do the
 * write, so its checks, activity log, webhooks and mails stay. Whoever may change /tender-desk. Returns an error or null.
 */
export async function saveTender(id: string, column: string, value: string): Promise<string | null> {
  if (!canWrite((await auth())?.user, TENDER_DESK)) return "You can view the tender desk, not change it.";
  if (!/^\d+$/.test(id)) return "Unknown tender.";
  try {
    const error = await save(Number(id), column, value);
    if (!error) changed();
    return error;
  } catch (e) {
    return e instanceof Error ? e.message : "Could not save.";
  }
}

import Link from "next/link";
import { buttonClass } from "@/components/ui/button";
import { Badge, Panel } from "@/components/ui/panel";
import { can } from "@/lib/access/roles";
import { db } from "@/lib/db";
import { deskLinks } from "@/lib/flow/types";
import { mayOpenDocket } from "@/lib/tender/own";
import { prismaDb } from "@/lib/tender/sql";
import { hasColumns } from "@/lib/access/columns";
import { ownNameOf } from "@/lib/access/own-dockets";
import { allocatedToOptions, readEnquiryDetail, readTenderRow } from "@/lib/tender/enquiry-detail";
import { editHref } from "../_access";
import { DocketHistory } from "../_tables";
import { EnquiryDetails, formatDate } from "./_details";
import { EditableFields } from "./_edit";

/** One docket's title, badges and panels: on its own page and in the enquiry list's side window (user, 16-Dec-26). Null: no such docket. */
export async function readDocket(docket: string, user: Parameters<typeof can>[0] & { email?: string | null; pages?: Record<string, unknown> | null }) {
  if (!(await mayOpenDocket(prismaDb(db), user, docket))) return null;
  const own = !!ownNameOf(user?.email); // his own dockets, without costing (user, 17-Dec-26)
  const [t, detail, options] = await Promise.all([readTenderRow(db, docket), readEnquiryDetail(db, docket), allocatedToOptions(db)]);
  if (!t) return null;
  const canEdit = can(user, "edit.enquiry") || can(user, "edit.tender");
  // laser-tender app/page.tsx:2034-2046 "Draft costing" (admin only): the right the costing actions ask for (app/quotation/costing/[docket]/actions.ts)
  const mayCost = can(user, "edit.settings");
  // TenderDetailSheet.tsx:146-150
  const badges = (
    <span className="flex flex-wrap items-center gap-1.5">
      <Badge tone="neutral">{t.docketNumber}</Badge>
      {t.enquiryDate && <Badge tone="neutral">{formatDate(t.enquiryDate)}</Badge>}
      {t.tenderPurchase && <Badge tone="neutral">{t.tenderPurchase}</Badge>}
      {t.quotationNumber && <Badge tone="neutral">{t.quotationNumber}</Badge>}
    </span>
  );
  const body = (
    <>
      <Panel id="edit" title="Editable fields" subtitle="Saved when you leave a field or press Enter; Escape puts the stored value back. Allocated To cannot be changed once set.">
        <EditableFields
          row={{
            docketNumber: t.docketNumber,
            allocatedTo: t.allocatedTo,
            status: t.status,
            contactNo: t.contactNo,
            emailId: t.emailId,
            emailSubjectLine: t.emailSubjectLine,
            reverseAuction: t.reverseAuctionApplicable,
            lostStillScope: t.LostStillScope,
            contractNo: t.contractNo,
          }}
          options={options}
          canEdit={canEdit}
        />
      </Panel>

      <EnquiryDetails
        t={t}
        detail={detail}
        costing={!own && hasColumns(user, "col:costing")}
        costingFile={!own && hasColumns(user, "col:costing")}
        actions={
          // TenderDetailSheet.tsx:313-317: shown when the enquiry sheet holds the docket (the edit page reads that row); the page itself says who may change what
          !own && (detail.enquiry.length > 0 || mayCost) && (
            <>
              {detail.enquiry.length > 0 && (
                <Link href={editHref(t.docketNumber)} className={buttonClass("secondary")}>
                  Edit enquiry / items
                </Link>
              )}
              {/* opens the docket's costing page, which has the run button, also before the first run */}
              {mayCost && (
                <Link href={deskLinks.costing(t.docketNumber)} className={buttonClass("secondary")}>
                  Draft costing
                </Link>
              )}
            </>
          )
        }
      />
      <Panel id="history" title="Status history, price variation and mails">
        <DocketHistory docket={t.docketNumber} />
      </Panel>
    </>
  );
  return { docketNumber: t.docketNumber, title: t.partyName || "Tender Details", badges, body };
}

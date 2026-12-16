import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { FlowPage } from "@/components/flow/page";
import { buttonClass } from "@/components/ui/button";
import { Badge, Panel } from "@/components/ui/panel";
import { can } from "@/lib/access/roles";
import { db } from "@/lib/db";
import { deskLinks } from "@/lib/flow/types";
import { allocatedToOptions, readEnquiryDetail, readTenderRow } from "@/lib/tender/enquiry-detail";
import { requireFlowUser } from "../../../flow/_auth";
import { FlowFrame } from "../../../flow/_frame";
import { DocketHistory } from "../../_tables";
import { EnquiryDetails, formatDate } from "../_details";
import { EditableFields } from "../_edit";
import { editHref } from "../../_access";

export const metadata = { title: "Enquiry docket" };
export const instant = false;

const decode = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};
/**
 * One enquiry docket, as laser-tender's detail sheet (components/TenderDetailSheet.tsx): header badges, the editable
 * fields, the details with raw-material rates, every Smartsheet column of the enquiry, and its items. Opened from the
 * enquiry list (/enquiry/enquiries) and Business Flow › Enquiries.
 */
export default async function EnquiryDocketPage({ params }: { params: Promise<{ docket: string }> }) {
  await connection();
  const docket = decode((await params).docket);
  const user = await requireFlowUser(`/enquiry/docket/${encodeURIComponent(docket)}`);
  const [t, detail, options] = await Promise.all([readTenderRow(db, docket), readEnquiryDetail(db, docket), allocatedToOptions(db)]);
  if (!t) notFound();
  const canEdit = can(user, "edit.enquiry") || can(user, "edit.tender");
  // laser-tender app/page.tsx:2034-2046 "Draft costing" (admin only): the right the costing actions ask for (app/quotation/costing/[docket]/actions.ts)
  const mayCost = can(user, "edit.settings");

  return (
    <FlowFrame>
      <FlowPage
        title={t.partyName || "Tender Details"}
        subtitle={<>Docket {t.docketNumber}: the fields the enquiry team edits, then everything the enquiry sheet holds for it.</>}
        back={{ href: "/enquiry/enquiries", label: "Enquiries" }}
        actions={
          // TenderDetailSheet.tsx:146-150
          <span className="flex flex-wrap items-center gap-1.5">
            <Badge tone="neutral">{t.docketNumber}</Badge>
            {t.enquiryDate && <Badge tone="neutral">{formatDate(t.enquiryDate)}</Badge>}
            {t.tenderPurchase && <Badge tone="neutral">{t.tenderPurchase}</Badge>}
            {t.quotationNumber && <Badge tone="neutral">{t.quotationNumber}</Badge>}
          </span>
        }
      >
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
          actions={
            // TenderDetailSheet.tsx:313-317: shown when the enquiry sheet holds the docket (the edit page reads that row); the page itself says who may change what
            (detail.enquiry.length > 0 || mayCost) && (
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
      </FlowPage>
    </FlowFrame>
  );
}

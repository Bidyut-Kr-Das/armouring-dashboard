import { connection } from "next/server";
import { FlowPage } from "@/components/flow/page";
import { flowThemeStyle } from "@/components/flow/theme";
import { Badge } from "@/components/ui/badge";
import { Panel } from "@/components/ui/panel";
import { db } from "@/lib/db";
import { readEnquiryDetail, readTenderRow } from "@/lib/tender/enquiry-detail";
import { EnquiryDetails, formatDate } from "../../docket/_details";
import { EditableFields } from "../../docket/_edit";
import { followupOf } from "../_who";
import { editFromFollowup } from "../actions";

export const metadata = { title: "Enquiry follow-up", robots: { index: false } };
export const instant = false;

/**
 * The form a WhatsApp follow-up links to (app/api/jobs/enquiry-followup): the follow-up fields (as on the docket page), then
 * everything held for the enquiry (the docket page's details, full enquiry and items), for the person it is allocated to. No sign-in: the signed link is the permission, for that one docket, for a week.
 */
export default async function FollowupPage({ params }: { params: Promise<{ token: string }> }) {
  await connection();
  const token = (await params).token;
  const who = await followupOf(token);
  const [row, detail] = who ? await Promise.all([readTenderRow(db, who.docket), readEnquiryDetail(db, who.docket)]) : [null, null];
  return (
    <div className="flex flex-1 flex-col text-ink" style={flowThemeStyle}>
      {!who ? (
        <FlowPage title="Enquiry follow-up">
          <p role="status" className="rounded-panel border border-line-2 bg-surface p-4 text-label font-semibold text-ink">
            This link has expired, or the docket is no longer allocated to you. Please use the link in the latest WhatsApp message.
          </p>
        </FlowPage>
      ) : (
        <FlowPage
          title={who.t.partyName || "Enquiry follow-up"}
          subtitle={<>Hi {who.name}, please fill the Status, Reverse Auction and Lost / Still Scope of docket {who.docket}.</>}
          actions={
            <span className="flex flex-wrap items-center gap-1.5">
              <Badge tone="neutral">{who.docket}</Badge>
              {row?.enquiryDate && <Badge tone="neutral">{formatDate(row.enquiryDate)}</Badge>}
              {who.t.tenderPurchase && <Badge tone="neutral">{who.t.tenderPurchase}</Badge>}
            </span>
          }
        >
          <Panel title="Follow-up" subtitle="Saved when you leave a field or tap a button. Once the Status is filled, the next message brings your next docket; until then this one comes again.">
            <EditableFields
              row={{
                docketNumber: who.docket,
                allocatedTo: who.t.allocatedTo,
                status: who.t.status,
                contactNo: who.t.contactNo,
                emailId: who.t.emailId,
                emailSubjectLine: who.t.emailSubjectLine,
                reverseAuction: who.t.reverseAuctionApplicable,
                lostStillScope: who.t.LostStillScope,
                contractNo: who.t.contractNo,
              }}
              options={[]}
              canEdit
              save={editFromFollowup.bind(null, token)}
            />
          </Panel>
          {row && detail && <EnquiryDetails t={row} detail={detail} costing={false} />}
        </FlowPage>
      )}
    </div>
  );
}

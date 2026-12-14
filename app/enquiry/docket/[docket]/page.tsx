import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import type { ReactNode } from "react";
import { FlowPage } from "@/components/flow/page";
import { buttonClass } from "@/components/ui/button";
import { Badge, Panel } from "@/components/ui/panel";
import { can } from "@/lib/access/roles";
import { db } from "@/lib/db";
import { deskLinks } from "@/lib/flow/types";
import { isWebLink } from "@/lib/tables/shared";
import { shownAttachment } from "@/lib/tender/attachment";
import { activeRates, allocatedToOptions, readEnquiryDetail, readTenderRow, type LabelValue } from "@/lib/tender/enquiry-detail";
import { requireFlowUser } from "../../../flow/_auth";
import { FlowFrame } from "../../../flow/_frame";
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
// TenderDetailSheet.tsx:7-12
const formatDate = (raw: string | null) => {
  if (!raw) return null;
  const d = new Date(raw);
  return isNaN(d.getTime()) ? raw : d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "2-digit" });
};

/** A label over its value; "–" when empty. Long text keeps its line breaks. */
function Facts({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
      {items.map(([k, v]) => (
        <div key={k} className="min-w-0">
          <dt className="text-caption text-ink-2">{k}</dt>
          <dd className="whitespace-pre-wrap wrap-break-word text-body">{v === null || v === undefined || v === "" ? "–" : v}</dd>
        </div>
      ))}
    </dl>
  );
}
const pairs = (fields: LabelValue[]): [string, ReactNode][] => fields.map((f) => [f.label, f.value]);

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
  const rates = activeRates(t);
  const attachment = shownAttachment(t.attachmentUrl);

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

        {/* TenderDetailSheet.tsx:278-311 */}
        <Panel id="details" title="Details">
          <Facts
            items={[
              ["Enquiry Date", formatDate(t.enquiryDate)],
              ["Docket Number", t.docketNumber],
              ["Party Name", t.partyName],
              ["Location / Utility", t.utility],
              ["Quotation Number", t.quotationNumber],
              ["Contract Number", t.contractNo],
              ["Quotation Date", t.quotationDate],
              ["Account Holder", t.accountHolder],
              ["Email Id", t.emailId],
              ["Email Subject Line", t.emailSubjectLine],
              ["Tender / Purchase / Budgetary / Laser Tender", t.tenderPurchase],
              ["CVA Value", t.cvaValue],
              ["Item Name", t.proposedErpItemName],
              ["Tender Qty", t.proposedQty],
              ["Price Basis", t.priceBasis],
              [
                "Attachment",
                // laser-tender app/api/costing/download/route.ts:32: a plain link opens; an office-server file is only named (lib/tender/attachment.ts)
                isWebLink(attachment) ? (
                  <a href={attachment.trim()} target="_blank" rel="noopener noreferrer" className="font-medium text-accent-ink hover:underline">
                    Open<span aria-hidden> ↗</span>
                    <span className="sr-only"> attachment (new tab)</span>
                  </a>
                ) : (
                  attachment
                ),
              ],
            ]}
          />
          {rates.length > 0 && (
            <div className="mt-4">
              <h3 className="mb-2 text-caption text-ink-2">Raw Materials</h3>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {rates.map((m) => (
                  <div key={m.label} className="rounded-control border border-line bg-ground px-2 py-1.5 text-label">
                    <span className="font-medium text-ink-2">{m.label}:</span> ₹{m.price}
                  </div>
                ))}
              </div>
            </div>
          )}
          {/* TenderDetailSheet.tsx:313-317: shown when the enquiry sheet holds the docket (the edit page reads that row); the page itself says who may change what */}
          {(detail.enquiry.length > 0 || mayCost) && (
            <div className="mt-4 flex flex-wrap gap-2">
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
            </div>
          )}
        </Panel>

        {/* TenderDetailSheet.tsx:319-344 */}
        {detail.enquiry.length > 0 && (
          <Panel id="full" title={`Full enquiry details (${detail.enquiry.length})`}>
            <Facts items={pairs(detail.enquiry)} />
          </Panel>
        )}
        {detail.items.length > 0 && (
          <Panel id="items" title={`Items (${detail.items.length})`}>
            <div className="space-y-5">
              {detail.items.map((item, i) => (
                <section key={i}>
                  <h3 className="mb-2 text-label font-medium">Item {i + 1}</h3>
                  <Facts items={pairs(item)} />
                </section>
              ))}
            </div>
          </Panel>
        )}
      </FlowPage>
    </FlowFrame>
  );
}

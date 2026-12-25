import { ArrowUpRight } from "lucide-react";
import type { ReactNode } from "react";
import { Panel } from "@/components/ui/panel";
import { isCostingField } from "@/lib/access/own-dockets";
import { isWebLink } from "@/lib/tables/shared";
import { shownAttachment } from "@/lib/tender/attachment";
import { activeRates, type EnquiryDetail, type LabelValue, type TenderRow } from "@/lib/tender/enquiry-detail";

// TenderDetailSheet.tsx:7-12
export const formatDate = (raw: string | null) => {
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

/** The docket's item lines, each with all its fields. `title`: e.g. "Cable items" on a docket opened on its cable part. */
export function ItemsPanel({ detail, costing = true, linePart, title = "Items" }: { detail: EnquiryDetail; costing?: boolean; linePart?: (i: number) => ReactNode; title?: string }) {
  if (!detail.items.length) return null;
  return (
    <Panel id="items" title={`${title} (${detail.items.length})`}>
      <div className="space-y-5">
        {detail.items.map((item, i) => (
          <section key={i}>
            <h3 className="mb-2 flex flex-wrap items-center gap-2 text-label font-medium">Item {i + 1}{linePart?.(i)}</h3>
            <Facts items={pairs(costing ? item : item.filter((f) => !isCostingField(f.label)))} />
          </section>
        ))}
      </div>
    </Panel>
  );
}

/**
 * Everything held for one enquiry (laser-tender components/TenderDetailSheet.tsx:278-344): the details with raw-material rates,
 * every Smartsheet column of the enquiry, and its items. On the docket page and on the WhatsApp follow-up form (app/enquiry/followup).
 * `costing` false: without raw-material rates, CVA, the stored costing sheet and every cost or rate field of the sheets (user, 17-Dec-26: the people
 * enquiries are allocated to see their data without costing). `actions`: buttons under the details (the docket page's links), none on the follow-up form.
 */
export function EnquiryDetails({ t, detail, actions, costing = true, costingFile = costing, linePart, items: withItems = true }: { /** false: the items are shown elsewhere (ItemsPanel, first, on a docket opened on its cable or conductor part) */ items?: boolean; t: TenderRow; detail: EnquiryDetail; actions?: ReactNode; /** beside an item's heading: its part, cable or conductor (lib/tender/part.ts) */ linePart?: (i: number) => ReactNode; costing?: boolean; /** the stored costing sheet: its own column set (lib/access/columns.ts) */ costingFile?: boolean }) {
  const rates = costing ? activeRates(t) : [];
  const attachment = shownAttachment(t.attachmentUrl);
  const shown = (fields: LabelValue[]) => pairs(costing ? fields : fields.filter((f) => !isCostingField(f.label)));
  return (
    <>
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
            ["Contact No", t.contactNo],
            ["Email Id", t.emailId],
            ["Email Subject Line", t.emailSubjectLine],
            ["Tender / Purchase / Budgetary / Laser Tender", t.tenderPurchase],
            ...(costing ? [["CVA Value", t.cvaValue] as [string, ReactNode]] : []),
            ["Item Name", t.proposedErpItemName],
            ["Tender Qty", t.proposedQty],
            ["Price Basis", t.priceBasis],
            ...(costingFile ? [[
              "Attachment",
              // laser-tender app/api/costing/download/route.ts:32: a plain link opens; an office-server file is only named (lib/tender/attachment.ts)
              isWebLink(attachment) ? (
                <a href={attachment.trim()} target="_blank" rel="noopener noreferrer" className="font-medium text-accent-ink hover:underline">
                  Open<ArrowUpRight className="inline size-3.5" aria-hidden />
                  <span className="sr-only"> attachment (new tab)</span>
                </a>
              ) : (
                attachment
              ),
            ] as [string, ReactNode]] : []),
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
        {actions && <div className="mt-4 flex flex-wrap gap-2">{actions}</div>}
      </Panel>

      {/* TenderDetailSheet.tsx:319-344 */}
      {detail.enquiry.length > 0 && (
        <Panel id="full" title={`Full enquiry details (${detail.enquiry.length})`}>
          <Facts items={shown(detail.enquiry)} />
        </Panel>
      )}
      {withItems && <ItemsPanel detail={detail} costing={costing} linePart={linePart} />}
    </>
  );
}

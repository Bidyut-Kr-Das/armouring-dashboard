import Link from "next/link";
import { buttonClass } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Panel } from "@/components/ui/panel";
import { can, fullAccess } from "@/lib/access/roles";
import { isPart, PART_LABEL, PARTS, readParts, type Part } from "@/lib/tender/part";
import { db } from "@/lib/db";
import { deskLinks } from "@/lib/flow/types";
import { mayOpenDocket } from "@/lib/tender/own";
import { prismaDb } from "@/lib/tender/sql";
import { hasColumns, onlyPart, partsOf } from "@/lib/access/columns";
import { ownNameOf } from "@/lib/access/own-dockets";
import { allocatedToOptions, readEnquiryDetail, readTenderRow } from "@/lib/tender/enquiry-detail";
import { editHref } from "../_access";
import { DocketHistory } from "../_tables";
import { EnquiryDetails, formatDate, ItemsPanel } from "./_details";
import { EditableFields, PartPick } from "./_edit";

/** One docket's title, badges and panels: on its own page and in the enquiry list's side window (user, 16-Dec-26). Null: no such docket. */
/** `part`: only the docket's cable (C) or conductor (CO) part, on a docket that holds both (lib/tender/part.ts): its own lines, Status, Allocated To and
 *  quotation number; the rest is the docket's, shared by both parts. Only the parts given to the reader on /dev/access (user, 24-Dec-26). */
export async function readDocket(docket: string, user: Parameters<typeof can>[0] & { email?: string | null; pages?: Record<string, unknown> | null }, part?: string | null) {
  if (!(await mayOpenDocket(prismaDb(db), user, docket))) return null;
  const own = !!ownNameOf(user?.email); // his own dockets, without costing (user, 17-Dec-26)
  const [t, detail, options] = await Promise.all([readTenderRow(db, docket), readEnquiryDetail(db, docket), allocatedToOptions(db)]);
  if (!t) return null;
  const given = partsOf(user);
  const parts = given.length ? await readParts(prismaDb(db), docket) : null;
  // a person given one part only reads a docket of both kinds as that part, never whole (user, 24-Dec-26)
  const only = onlyPart(user);
  // a part's badge opens that part's details, its items first, also on a docket of one kind (user, 24-Dec-26)
  const p: Part | null = !parts ? null : only && parts.split ? only : isPart(part) && given.includes(part) && parts[part].lines > 0 ? part : null;
  const ownPart = !!p && parts!.split; // only a docket of both kinds gives a part its own Status and Allocated To
  const mine = p ? parts![p] : null;
  // a part's own value, else the docket's
  const status = mine?.status ?? t.status, allocatedTo = mine?.allocatedTo ?? t.allocatedTo;
  const lines = detail.lines ?? [];
  const shownDetail = p ? { ...detail, items: detail.items.filter((_, i) => lines[i]?.part === p), lines: lines.filter((l) => l.part === p) } : detail;
  const shownT = p ? { ...t, docketNumber: t.docketNumber + p, status, allocatedTo, quotationNumber: mine!.quotationNo ?? t.quotationNumber, quotationDate: mine!.quotationDate ?? t.quotationDate, proposedErpItemName: mine!.items, proposedQty: mine!.qtys } : t;
  const canEdit = can(user, "edit.enquiry") || can(user, "edit.tender");
  // laser-tender app/page.tsx:2034-2046 "Draft costing" (admin only): the right the costing actions ask for (app/quotation/costing/[docket]/actions.ts)
  const mayCost = can(user, "edit.settings");
  // TenderDetailSheet.tsx:146-150
  const badges = (
    <span className="flex flex-wrap items-center gap-1.5">
      <Badge tone="neutral">{t.docketNumber}{p}</Badge>
      {p && <Badge tone="good">{PART_LABEL[p]}</Badge>}
      {t.enquiryDate && <Badge tone="neutral">{formatDate(t.enquiryDate)}</Badge>}
      {t.tenderPurchase && <Badge tone="neutral">{t.tenderPurchase}</Badge>}
      {t.quotationNumber && <Badge tone="neutral">{t.quotationNumber}</Badge>}
    </span>
  );
  const linePart = parts && fullAccess(user?.role) ? (i: number) => <PartPick id={shownDetail.lines![i].id} part={shownDetail.lines![i].part} /> : undefined;
  const body = (
    <>
      {/* opened on a part: that part's items first (user, 24-Dec-26: the badge opens the details of the cables) */}
      {p && <ItemsPanel detail={shownDetail} costing={!own && hasColumns(user, "col:costing")} linePart={linePart} title={`${PART_LABEL[p]} items`} />}
      <Panel id="edit" title="Editable fields" subtitle={`Saved when you leave a field or press Enter; Escape puts the stored value back. Allocated To cannot be changed once set.${ownPart ? ` Status and Allocated To are the ${PART_LABEL[p].toLowerCase()} part's own; the other fields are shared by both parts.` : ""}`}>
        {parts?.split && !p && (
          <p className="mb-4 text-label text-ink-2">
            This docket holds cables and conductors. What is set here is for the whole docket, until a part has its own:{" "}
            {PARTS.filter((x) => given.includes(x)).map((x) => `${t.docketNumber}${x} (${PART_LABEL[x]}): ${parts[x].status ?? t.status ?? "no status"}, ${parts[x].allocatedTo ?? t.allocatedTo ?? "not allocated"}`).join("; ")}.
          </p>
        )}
        <EditableFields
          key={p ?? "all"}
          part={ownPart ? p : null}
          partAllocated={!!mine?.allocatedTo}
          row={{
            docketNumber: t.docketNumber,
            allocatedTo,
            status,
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
        t={shownT}
        detail={shownDetail}
        items={!p}
        linePart={linePart}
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
  return { docketNumber: t.docketNumber, title: t.partyName || "Tender Details", badges, body, parts: parts?.split ? { C: given.includes("C") ? parts.C.lines : null, CO: given.includes("CO") ? parts.CO.lines : null, current: p, whole: !only } : null };
}

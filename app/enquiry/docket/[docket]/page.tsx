import { notFound } from "next/navigation";
import { connection } from "next/server";
import { FlowPage, LinkSwitch } from "@/components/flow/page";
import { requireFlowUser } from "../../../flow/_auth";
import { FlowFrame } from "../../../flow/_frame";
import { readDocket } from "../_docket";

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
 * fields, the details with raw-material rates, every Smartsheet column of the enquiry, and its items. Opened from Business
 * Flow › Enquiries; the enquiry list shows the same in a side window (../open.tsx).
 */
export default async function EnquiryDocketPage({ params, searchParams }: { params: Promise<{ docket: string }>; searchParams: Promise<{ part?: string | string[] }> }) {
  await connection();
  const docket = decode((await params).docket);
  const user = await requireFlowUser(`/enquiry/docket/${encodeURIComponent(docket)}`);
  const part = (await searchParams).part;
  const d = await readDocket(docket, user, typeof part === "string" ? part : null);
  const href = `/enquiry/docket/${encodeURIComponent(docket)}`;
  if (!d) notFound();

  return (
    <FlowFrame>
      <FlowPage
        title={d.title}
        subtitle={<>Docket {d.docketNumber}: the fields the enquiry team edits, then everything the enquiry sheet holds for it.</>}
        back={{ href: "/enquiry/enquiries", label: "Enquiries" }}
        actions={d.badges}
      >
        {/* a docket of cables and conductors: its two parts (lib/tender/part.ts) */}
        {d.parts && (
          <LinkSwitch
            label="Part"
            current={d.parts.current ?? ""}
            options={[
              ...(d.parts.whole ? [{ value: "", label: "Whole docket", href }] : []),
              ...(d.parts.C !== null ? [{ value: "C", label: `${d.docketNumber}C Cable`, href: `${href}?part=C`, count: d.parts.C }] : []),
              ...(d.parts.CO !== null ? [{ value: "CO", label: `${d.docketNumber}CO Conductor`, href: `${href}?part=CO`, count: d.parts.CO }] : []),
            ]}
          />
        )}
        {d.body}
      </FlowPage>
    </FlowFrame>
  );
}

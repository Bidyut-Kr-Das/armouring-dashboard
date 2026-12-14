import { DeskPage } from "../_desk";

export const metadata = { title: "Enquiry desk" };
export const instant = false;
export const maxDuration = 300; // "Refresh data" on the enquiry list reads Smartsheet as the scheduled job does

export default function EnquiryDeskPage(props: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <DeskPage stage="enquiry" {...props} />;
}

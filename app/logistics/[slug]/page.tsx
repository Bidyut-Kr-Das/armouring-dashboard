import { DeskPage } from "../../enquiry/_desk";

export const metadata = { title: "Logistics desk" };
export const instant = false;
export const maxDuration = 120; // "Refresh and sync": the truck sheet, then the ERP copy

export default function LogisticsDeskPage(props: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <DeskPage stage="logistics" {...props} />;
}

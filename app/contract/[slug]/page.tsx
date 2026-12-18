import { DeskPage } from "../../enquiry/_desk";

export const metadata = { title: "Contract desk" };
export const instant = false;
export const maxDuration = 300; // "Sync": the page's Google Sheet is copied inside the page's limit

export default function ContractDeskPage(props: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <DeskPage stage="contract" {...props} />;
}

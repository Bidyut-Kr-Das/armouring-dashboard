import { redirect } from "next/navigation";

/** Old address: the mails are the Mails tab of Enquiries now (user, 15-Dec-26). */
export default async function EnquiryMailsPage({ searchParams }: { searchParams: Promise<{ show?: string | string[] }> }) {
  const { show } = await searchParams;
  redirect(`/enquiry/enquiries?tab=mails${typeof show === "string" ? `&show=${encodeURIComponent(show)}` : ""}`);
}

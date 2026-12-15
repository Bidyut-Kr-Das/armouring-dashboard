import { redirect } from "next/navigation";

/** Old address: a docket's mails are in its row's dropdown on Enquiries now (user, 15-Dec-26). */
export default function EnquiryMailsPage() {
  redirect("/enquiry/enquiries");
}

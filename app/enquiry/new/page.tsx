import { redirect } from "next/navigation";

/** Old address: a new enquiry is the "New enquiry" dialog on Enquiries now (user, 15-Dec-26). */
export default function NewEnquiryPage() {
  redirect("/enquiry/enquiries");
}

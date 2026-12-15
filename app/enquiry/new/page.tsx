import { redirect } from "next/navigation";

/** Old address: a new enquiry is the "New enquiry" dialog on Enquiries, the ones made here its "Created in app" tab (user, 15-Dec-26). */
export default function NewEnquiryPage() {
  redirect("/enquiry/enquiries?tab=new");
}

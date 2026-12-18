import { redirect } from "next/navigation";

/** 0 Marketing > Tender desk opens on its first stage. */
export default function TenderDeskHome() {
  redirect("/tender-desk/find");
}

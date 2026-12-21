import { redirect } from "next/navigation";

/** HR opens on its one page, Recruitment (user, 21-Dec-26). */
export default function HrPage() {
  redirect("/hr/recruitment");
}

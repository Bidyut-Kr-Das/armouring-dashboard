import { redirect } from "next/navigation";

/** Management opens on its one page, Meeting (user, 22-Dec-26). */
export default function ManagementPage() {
  redirect("/management/meeting");
}

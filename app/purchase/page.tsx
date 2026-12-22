import { redirect } from "next/navigation";

// 0 Purchase (user, 16-Dec-26) opens on its first page: Packing material > Drum (user, 22-Dec-26).
export default function PurchasePage() {
  redirect("/purchase/packing-material/drum");
}

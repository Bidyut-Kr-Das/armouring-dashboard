import { redirect } from "next/navigation";
import { KHG_SECTIONS } from "@/lib/khg-unit/sections";
import { plantOf } from "@/lib/plant-request";

// Cable mfg unit new opens on its first sub-head (Capital goods purchase).
export default async function KhgUnitHome({ params }: { params: Promise<{ plant: string }> }) {
  const plant = await plantOf(params);
  redirect(`/${plant}/khg-unit/${KHG_SECTIONS[0].slug}`);
}

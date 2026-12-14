import { notFound } from "next/navigation";
import { connection } from "next/server";
import { sectionOf } from "@/lib/khg-unit/data";
import { KHG_SECTIONS } from "@/lib/khg-unit/sections";
import { plantOf } from "@/lib/plant-request";
import { KhgShell, SubjectPanel } from "../_shell";

// Cable mfg unit new – one sub-head (Puja, 14-Dec-26): its section of the MD's brief "Cable Manufacturing unit New"
// (14-Dec-26) with the sheets and apps it is tracked in.
export const instant = false;

export async function generateMetadata({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  const x = KHG_SECTIONS.find((s) => s.slug === section);
  return { title: x ? `Cable mfg unit new – ${x.label}` : "Cable mfg unit new" };
}

export default async function KhgUnitSection({ params }: { params: Promise<{ plant: string; section: string }> }) {
  await connection();
  const plant = await plantOf(params);
  const { section } = await params;
  const x = KHG_SECTIONS.find((s) => s.slug === section);
  const s = x && sectionOf(x.no);
  if (!x || !s || plant !== "kgp") notFound(); // Kharagpur only (user, 14-Dec-26)
  return (
    <KhgShell plant={plant} title={x.label}>
      <SubjectPanel s={s} />
    </KhgShell>
  );
}

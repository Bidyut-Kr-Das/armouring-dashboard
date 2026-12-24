import { dbFor } from "@/lib/db";

/**
 * When the ERP GRNs were last read, for the page header. GRN lines name their PO only in ERP's last few days
 * (ITX_RECENT), so a sync that stays off longer loses that link: the page says so after one day.
 */
export async function syncNote() {
  const asOf = (await dbFor("kgp").dpPoLine.findFirst({ select: { asOf: true } }))?.asOf ?? null;
  if (!asOf) return "ERP GRNs not read yet";
  const at = `ERP GRNs read ${asOf.toISOString().slice(0, 16).replace("T", " ")} UTC`;
  return Date.now() - asOf.getTime() > 86_400_000 ? `${at}. Out of date: more than a day old. A GRN of a missed day loses its PO link and must be entered as an arrival` : at;
}

import { connection } from "next/server";
import { auth } from "@/auth";
import { clubData, cachedPpCounts, cachedPpSizes } from "@/lib/cached";
import { CLEAR_COUNT, stripWireRows } from "@/lib/tables/defs-other";
import { plantWithTab } from "@/lib/plant-request";
import { Shell } from "@/components/dhulagori/shell";
import { ServerTable } from "@/components/table/server-table";
import { setStripWireCount } from "../club-run/actions";
import { fullAccess } from "@/lib/access/roles";

// Poly Park rules PCR-I-01..03 and P13 (MD 17-Dec-26): every armoured cable item, its armour from the ERP BOM, and the
// wire / strip count and aluminium armour size (Normal, IS) from the lot sheet's Strip-Wire Count table. Only the count
// can be changed here; the armouring machine follows from it (PCR-H).
export const metadata = { title: "Strip-Wire Count" };
export const instant = false;

/** The table's dropdown save: the same action as the form had, which checks the MD's role again. */
async function saveCount(item: string, _column: string, value: string): Promise<string | null> {
  "use server";
  const form = new FormData();
  form.set("item", item);
  form.set("count", value === CLEAR_COUNT ? "" : value);
  return setStripWireCount(form).then(
    () => null,
    (e: unknown) => (e instanceof Error ? e.message : "Could not save."),
  );
}

export default async function StripWirePage({ params }: { params: Promise<{ plant: string }> }) {
  await connection();
  const plant = await plantWithTab(params, "/strip-wire");
  const [d, counts, sizes, session] = await Promise.all([clubData(plant), cachedPpCounts(plant), cachedPpSizes(plant), auth()]);
  const items = stripWireRows(d, counts, sizes);
  const open = items.filter((i) => !i.count).length;

  return (
    <Shell
      plant={plant}
      active="/strip-wire"
      title="Strip-Wire Count"
      subtitle={`Every armoured cable item still to make: ${items.length} items, ${open} without a count. Count, and the Normal / IS size of aluminium armour, are read on every sync from the lot sheet's Strip-Wire Count table (that table wins over a count saved here); the armouring machine is decided from the count. Steel armour size is read from the ERP BOM.`}
    >
      <ServerTable name="dg-strip-wire" machineCode={plant.toUpperCase()} edit={fullAccess(session?.user?.role) ? { key: "item", save: saveCount } : undefined} />
    </Shell>
  );
}

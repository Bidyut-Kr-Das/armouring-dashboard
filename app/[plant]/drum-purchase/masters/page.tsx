import { Accordion } from "@/components/ui/accordion";
import { connection } from "next/server";
import { auth } from "@/auth";
import { can } from "@/lib/access/roles";
import { InnerTabs } from "@/components/flow/page";
import { Panel } from "@/components/ui/panel";
import { ServerTable, tableProps } from "@/components/table/server-table";
import { canWrite } from "@/lib/access/pages";
import { viewOnly } from "@/lib/access/roles";
import { dbFor } from "@/lib/db";
import { BOARD_KINDS, dpSettings } from "@/lib/drum-purchase/data";
import { plantOf } from "@/lib/plant-request";
import { DrumShell } from "../_shell";
import { AddRate, RatesTable, SettingsEditor, VendorDetails, VendorRuleForm } from "../_parts";

// Drum purchase masters (guide 6.1, 5B.1): vendors and the delivery-time master (per vendor × item × plant, filled
// gradually: blank = default), the drum BOM, items with ERP stock, the drum per contract + item, and the settings.
export const metadata = { title: "Drum purchase – Masters" };
export const instant = false;

export default async function DrumMastersPage({ params, searchParams }: { params: Promise<{ plant: string }>; searchParams: Promise<{ tab?: string | string[] }> }) {
  await connection();
  const plant = await plantOf(params);
  const [session, s] = await Promise.all([auth(), dpSettings()]);
  const user = session?.user;
  const editSettings = !!user && can(user, "edit.settings");
  // The purchase team keeps the vendors and their rates (guide of 23-Dec-26), besides the approvers and settings editors.
  const editMaster = !!user && !viewOnly(user) && (editSettings || canWrite(user, "/purchase") || can(user, "approve") || s.approvers.map((a) => a.toLowerCase()).includes((user.email ?? "").toLowerCase()));
  const code = plant.toUpperCase();
  const on = (kinds: readonly string[]) => (kinds.every((k) => s.autoIndentKinds.includes(k)) ? "1" : "");
  // One table per tab: stacked tables each sized to the window pushed each other and the page jumped (user, 17-Dec-26).
  const tabs = [{ id: "vendors", label: "Vendors and delivery times" }, { id: "rates", label: "Vendor rates" }, { id: "bom", label: "Drum BOM" }, { id: "items", label: "Items and ERP stock" }, { id: "order-drums", label: "Drum per contract + item" }, { id: "settings", label: "Settings" }];
  const asked = (await searchParams).tab;
  const tab = tabs.find((t) => t.id === asked)?.id ?? "vendors";
  return (
    <DrumShell plant={plant} title="Drum purchase masters" subtitle="The app holds these now; the sheets were imported once and are not written. A missing delivery time uses the default in the settings, so nothing waits for the master to be complete.">
      <InnerTabs label="Tables" tabs={tabs} current={tab} href={(t) => `?tab=${t.id}`} />
      {tab === "vendors" && (
      <Panel id="vendors" title="Vendors and delivery times" aside={editMaster ? <VendorDetails vendors={await vendors()} /> : undefined}>
        <div className="mb-3">
          <Accordion title="Add or change a vendor row">{user ? <VendorRuleForm /> : <p className="text-label text-ink-2">Sign in to add or change a vendor row.</p>}</Accordion>
        </div>
        <ServerTable name="dp-vendor-rules" machineCode={code} />
      </Panel>
      )}
      {tab === "rates" && (
      <Panel id="rates" title="Vendor rates" subtitle="A confirmed rate shows as the last rate in Orders to place, until an order gives a later one. An imported rate is not used until someone confirms it" aside={editMaster ? <AddRate vendors={(await vendors()).map((v) => v.name)} items={await items()} plant={plant === "dhulagori" ? "dhulagori" : "kgp"} /> : undefined}>
        <RatesTable table={await tableProps({ name: "dp-vendor-rates", machineCode: code })} mayEdit={editMaster} />
      </Panel>
      )}
      {tab === "settings" && (
      <Panel id="settings" title="Settings" subtitle="Rules kept as values, not code">
        {editSettings ? (
          <SettingsEditor
            start={{
              readyByCableDays: String(s.readyByCableDays), readyByRaccoonDays: String(s.readyByRaccoonDays), battenCftPerDay: String(s.battenCftPerDay), receiveDays: String(s.receiveDays),
              assemblyKgp: String(s.assemblyDays.kgp), assemblyPp: String(s.assemblyDays.dhulagori), flangeDays: String(s.defaultLead.flange?.days ?? 5), flangePerQty: String(s.defaultLead.flange?.perQty ?? ""),
              graceDays: String(s.graceDays), approvers: s.approvers.join(", "), cftTol: String(s.cftTol), cftTolPct: String(s.cftTolPct), dailyListTo: s.dailyListTo.join(", "),
              indentFlange: on(BOARD_KINDS.flange), indentInner: on(BOARD_KINDS.inner), indentRods: on(BOARD_KINDS.rods),
            }}
          />
        ) : (
          <p className="text-label text-ink-2">{`Drum ready ${s.readyByCableDays} days before outer sheath (ACSR Raccoon ${s.readyByRaccoonDays}) · outer batten fitting 1 day per ${s.battenCftPerDay} CFT · assembly ${s.assemblyDays.kgp} day(s) Kharagpur, ${s.assemblyDays.dhulagori} Poly Park · flange delivery ${s.defaultLead.flange?.days} days per ${s.defaultLead.flange?.perQty ?? "order"} + ${s.graceDays} days grace · a CFT item closes within ${s.cftTol} CFT or ${s.cftTolPct} % · system indents for ${s.autoIndentKinds.join(", ") || "nothing"} · daily list to ${s.dailyListTo.join(", ") || "nobody yet"}`}</p>
        )}
      </Panel>
      )}
      {tab === "bom" && (
      <Panel id="bom" title="Drum BOM" subtitle="Per drum code: flanges, tie rods, inner batten CFT, plates. From the wooden drum requirement tab (2025 rows): Sambhu to confirm">
        <ServerTable name="dp-drum-bom" machineCode={code} />
      </Panel>
      )}
      {tab === "items" && (
      <Panel id="items" title="Items and ERP stock" subtitle="Drum material in ERP STOCK_REPORT: KGP sheds = Kharagpur, S1–S10 = Poly Park">
        <ServerTable name="dp-items" machineCode={code} />
      </Panel>
      )}
      {tab === "order-drums" && (
      <Panel id="order-drums" title="Drum per contract + item" subtitle="Samrat–Vinay–Dhiraj sheet, read on every drum purchase sync: pack length AO, drum code AR, drum AS, outer batten AU (blank = not decided). FINANCIAL CLEARANCE is not read">
        <ServerTable name="dp-order-drums" machineCode={code} />
      </Panel>
      )}
    </DrumShell>
  );
}

const vendors = () => dbFor("kgp").dpVendor.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { name: true, supplierCode: true, phone: true, email: true } });
const items = () => dbFor("kgp").dpItem.findMany({ where: { kind: { not: "other" } }, orderBy: [{ kind: "asc" }, { name: "asc" }], select: { code: true, name: true, kind: true } });

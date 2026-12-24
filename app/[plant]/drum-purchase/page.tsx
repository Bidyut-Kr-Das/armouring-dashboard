import { connection } from "next/server";
import { InnerTabs } from "@/components/flow/page";
import { Panel } from "@/components/ui/panel";
import { ServerTable } from "@/components/table/server-table";
import { BOARD_KINDS, loadBoards } from "@/lib/drum-purchase/data";
import { loadOuter } from "@/lib/drum-purchase/outer";
import { PLANT_NAME, type DpPlant } from "@/lib/drum-purchase/settings";
import { plantOf } from "@/lib/plant-request";
import { DrumShell } from "./_shell";

// Drum purchase, screen 1 (guide 6.2): per flange, the need of the drums still to make on the latest card, stock here
// and at the other plant (transfer before buying), open requisitions, and what is still to arrange, late first. What is
// still to arrange becomes a system indent sent for approval (lib/drum-purchase/auto.ts). What the ERP GRNs of an order
// have received leaves the open requisitions, as it is in stock by then (guide of 23-Dec-26).
export const metadata = { title: "Drum purchase – Requirement" };
export const instant = false;

export default async function DrumRequirementPage({ params, searchParams }: { params: Promise<{ plant: string }>; searchParams: Promise<{ tab?: string | string[] }> }) {
  await connection();
  const plant = await plantOf(params);
  const dp: DpPlant = plant === "dhulagori" ? "dhulagori" : "kgp";
  const [board, inner, rods] = await loadBoards(dp);
  const short = (b: typeof board) => b.rows.filter((r) => r.purchase > 0).length;
  const awaiting = board.rows.reduce((a, r) => a + r.awaitingNos.length, 0);
  const s = board.settings;
  // One table per tab: two tables each sized to the window pushed each other and the page jumped (user, 17-Dec-26).
  const tabs = [{ id: "board", label: "Flanges" }, { id: "inner", label: "Inner leggings" }, { id: "outer", label: "Outer leggings" }, { id: "rods", label: "Tie rods and plates" }, ...(board.missing.length ? [{ id: "wrong-bom", label: "Wrong BOM" }] : [])];
  const asked = (await searchParams).tab;
  const tab = tabs.find((t) => t.id === asked)?.id ?? "board";
  // A material's system indents are raised only once it is switched on in the settings (leggings: after the drum BOM is confirmed).
  const indents = (kinds: readonly string[]) => (kinds.every((k) => s.autoIndentKinds.includes(k)) ? "system indents are raised for what is still to arrange" : "no system indents yet: raise a requisition by hand until the drum BOM is confirmed");
  const other = (b: typeof board, what: string, kinds: readonly string[]) => `${b.rows.length} items · ${short(b)} still to arrange · need = drums still to assemble × ${what} per drum (drum BOM) · ${b.missing.length} drum lines on the card have no ${what} in the drum BOM and are not counted · ${indents(kinds)}`;
  return (
    <DrumShell
      plant={plant}
      title={`Drum purchase · ${PLANT_NAME[dp]}`}
      subtitle={
        <>
          Flanges are matched by flange (diameter × thickness × C), never by drum. Need = drums still to assemble on the latest card × flanges per drum (drum BOM). Stock here and at the other plant is ERP stock; free
          stock at the other plant moves before anything is bought; open requisitions count next. Flanges needed by = first drum ready-by − {s.assemblyDays[dp]} day(s) assembly − {s.receiveDays} day(s) receiving; order by =
          that − delivery days (master, else {s.defaultLead.flange?.days ?? "–"} days per {s.defaultLead.flange?.perQty ?? "order"} + {s.graceDays} days grace).
        </>
      }
      updated={`Card ${board.issue ?? "– (no drum requirement on this plant's cards yet)"} · ERP stock ${board.stockAsOf ? board.stockAsOf.slice(0, 16).replace("T", " ") + " UTC" : "not read yet"}`}
    >
      <InnerTabs label="Tables" tabs={tabs} current={tab} href={(t) => `?tab=${t.id}`} />
      {tab === "board" ? (
        <Panel id="board" title="Flange requirement" subtitle={`${board.rows.length} flanges · ${short(board)} still to arrange · ${awaiting} system indents awaiting approval (Requisitions)`}>
          <ServerTable name="dp-board" machineCode={dp.toUpperCase()} />
        </Panel>
      ) : tab === "inner" ? (
        <Panel id="inner" title="Inner legging requirement" subtitle={other(inner, "inner legging CFT", BOARD_KINDS.inner)}>
          <ServerTable name="dp-inner" machineCode={dp.toUpperCase()} />
        </Panel>
      ) : tab === "outer" ? (
        <OuterPanel fitting={s.battenCftPerDay} code={dp.toUpperCase()} />
      ) : tab === "rods" ? (
        <Panel id="rods" title="Tie rod and plate requirement" subtitle={other(rods, "tie rods and plates", BOARD_KINDS.rods)}>
          <ServerTable name="dp-rods" machineCode={dp.toUpperCase()} />
        </Panel>
      ) : (
        <Panel id="wrong-bom" title="Wrong BOM" subtitle="Drums on the card whose flange the drum BOM does not give: not counted in the flange requirement until the BOM is confirmed">
          <ServerTable name="dp-missing" machineCode={dp.toUpperCase()} />
        </Panel>
      )}
    </DrumShell>
  );
}

/** Outer leggings: per open contract item whose flag asks for them or is not decided. Both plants. */
async function OuterPanel({ fitting, code }: { fitting: number; code: string }) {
  const rows = await loadOuter();
  const n = (st: string) => rows.filter((r) => r.status === st).length;
  return (
    <Panel
      id="outer"
      title="Outer legging requirement"
      subtitle={`${rows.length} open contract items, both plants · ${n("Not decided")} not decided (blank in the sheet is never "not required") · ${rows.filter((r) => r.diInHand > 0).length} with a DI in hand · ${rows.filter((r) => r.cft === null).length} without CFT: the drum BOM has no outer legging line for their drum yet · no expected DI date is recorded anywhere yet, so a line that asks for outer leggings stays provisional and nothing is raised from it · needed by = DI date − fitting (1 day per ${fitting} CFT), never before the inspection`}
    >
      <ServerTable name="dp-outer" machineCode={code} />
    </Panel>
  );
}

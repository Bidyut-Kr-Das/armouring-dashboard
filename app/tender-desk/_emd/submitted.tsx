import { auth } from "@/auth";
import { tableProps } from "@/components/table/server-table";
import { canWrite } from "@/lib/access/pages";
import { TENDER_DESK } from "@/lib/tender-desk/pages";
import type { StageTabs } from "../_tabs";
import { EmdTable } from "./table";

/** Submitted > EMD tracker (lib/tables/defs-tx-emd.ts "tx-emd"); the lead wires it into SUBMITTED_TABS. */
export const SUBMITTED_EMD_TABS: StageTabs = {
  emd: async () => (
    <EmdTable props={await tableProps({ name: "tx-emd", machineCode: "FLOW", plant: "kgp" })} mayWrite={canWrite((await auth())?.user, TENDER_DESK)} />
  ),
};

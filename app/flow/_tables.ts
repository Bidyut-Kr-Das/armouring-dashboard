import { auth } from "@/auth";
import { tableProps } from "@/components/table/server-table";
import { tableFor } from "@/lib/tables/own";
import { flowKey, FLOW_TABLES } from "@/lib/tables/defs-flow";

/**
 * Props of a Business Flow table (lib/tables/defs-flow.ts) for <FlowTable>. Company level, so a fixed machine code; the
 * page's view goes as the scope key. `href` links (the plant's order chain) are Kharagpur's.
 */
export const flowProps = async (name: keyof typeof FLOW_TABLES, view: Record<string, string | undefined> = {}, filters?: Record<string, string | undefined>) => {
  // without the column sets not given to the reader (lib/access/columns.ts); the same for every viewer (cached) when nothing is taken out
  const mine = tableFor(FLOW_TABLES[name], (await auth())?.user);
  return tableProps({
    ...(mine && mine !== FLOW_TABLES[name] ? { def: mine } : { name }),
    machineCode: "FLOW",
    plant: "kgp",
    scopeKey: flowKey(view),
    initialFilters: filters && Object.fromEntries(Object.entries(filters).flatMap(([k, v]) => (v ? [[k, [v]]] : []))),
  });
};

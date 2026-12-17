import { connection } from "next/server";
import { ServerTable, tableProps } from "@/components/table/server-table";
import { KhgPermsProvider } from "../perms";
import { khgPerms } from "@/lib/khg/guard";
import { CapitalApp } from "./app";
import { loadCapitalGoods } from "./load";
import { NewVendorsTable } from "./new-vendors-table";
import "./style.css";

// Capital goods purchase (Cable mfg unit new): the claude.ai app of the same name, inside the dashboard in the dashboard's
// design system (user, 15-Dec-26; docs/khg-apps-rules.md section 7). Its decision, status, vendor, site and switch controls write the sheet
// (actions-pending.ts, actions-vendor.ts, actions-manager.ts); the send controls are still switched off. The Purchase
// manager page (17-Dec-26 version) and "Run search on the server" (/api/khg/ai-search) are MD only.

export default async function App() {
  await connection(); // live sheet data: read at request time, never prerendered
  const [data, perms, newVendors] = await Promise.all([loadCapitalGoods(), khgPerms(), tableProps({ name: "khg-new-vendors", machineCode: "KGP" })]);
  return (
    <KhgPermsProvider value={perms}>
      <div className="khg-capital">
        {/* Compare offers is a data table: the one shared table (CLAUDE.md), left out of the app's own CSS (.kc-table). */}
        <CapitalApp
          data={data}
          newVendorsTable={
            <div className="kc-table">
              <NewVendorsTable table={newVendors} />
            </div>
          }
          compareTable={
            <div className="kc-table">
              <ServerTable name="khg-compare" machineCode="KGP" />
            </div>
          }
        />
      </div>
    </KhgPermsProvider>
  );
}

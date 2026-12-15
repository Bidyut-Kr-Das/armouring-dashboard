import { connection } from "next/server";
import { ServerTable } from "@/components/table/server-table";
import { CapitalApp } from "./app";
import { loadCapitalGoods } from "./load";
import "./style.css";

// Capital goods purchase (Cable mfg unit new): the claude.ai app of the same name, inside the dashboard in the dashboard's design
// system (user, 15-Dec-26; docs/khg-apps-rules.md section 7). Read only in this pass: every write / approve / send control is shown
// as in the app but switched off, and the AI vendor search is hidden.

export default async function App() {
  await connection(); // live sheet data: read at request time, never prerendered
  const data = await loadCapitalGoods();
  return (
    <div className="khg-capital">
      {/* Compare offers is a data table: the one shared table (CLAUDE.md), left out of the app's own CSS (.kc-table). */}
      <CapitalApp
        data={data}
        compareTable={
          <div className="kc-table">
            <ServerTable name="khg-compare" machineCode="KGP" />
          </div>
        }
      />
    </div>
  );
}

import { Geist } from "next/font/google";
import { connection } from "next/server";
import { ServerTable } from "@/components/table/server-table";
import { KhgPermsProvider } from "../perms";
import { khgPerms } from "@/lib/khg/guard";
import { CapitalApp } from "./app";
import { loadCapitalGoods } from "./load";
import "./style.css";

// Capital goods purchase (Cable mfg unit new): the claude.ai app of the same name, inside the dashboard with its own
// look (docs/khg-apps-rules.md sections 6 and 7). Its decision, status, vendor, site and switch controls write the sheet
// (actions-pending.ts, actions-vendor.ts); the send controls are still switched off and the AI vendor search is hidden.
// The app's own font, on the wrapper only: Geist 400 / 500 / 700, as its Google Fonts link asked for.
const geist = Geist({
  variable: "--font-khg-capital",
  weight: ["400", "500", "700"],
  subsets: ["latin"],
});

export default async function App() {
  await connection(); // live sheet data: read at request time, never prerendered
  const [data, perms] = await Promise.all([loadCapitalGoods(), khgPerms()]);
  return (
    <KhgPermsProvider value={perms}>
      <div className={`khg-capital ${geist.variable}`}>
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
    </KhgPermsProvider>
  );
}

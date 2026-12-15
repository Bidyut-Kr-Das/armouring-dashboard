import { Geist } from "next/font/google";
import { ServerTable } from "@/components/table/server-table";
import { records, tabOf } from "@/lib/khg/live";
import { liveTabs } from "@/lib/khg/live-read";
import {
  CALLLIST_TABS,
  EMPTY,
  parseDue,
  parseLog,
  parseNotResponding,
  parseToVerify,
  refreshedOf,
  type CallListData,
} from "@/lib/khg/apps/call-list";
import { KhgPermsProvider } from "../perms";
import { khgPerms } from "@/lib/khg/guard";
import { CallList } from "./call-list";
import "./style.css";

// The app's own face (docs/khg-apps-rules.md section 7): Geist 400 / 500 / 700, on the wrapper only.
const geist = Geist({
  variable: "--font-khg-calllist",
  weight: ["400", "500", "700"],
  subsets: ["latin"],
});

/** The call list as the sheet "Purchase – Vendor Call List" has it now (live, cached at most 30 s). Never invents a row. */
async function load(): Promise<CallListData> {
  const read = await liveTabs("CALLLIST", CALLLIST_TABS);
  if (!read.ok) return { ...EMPTY, notice: read.message };
  return {
    due: parseDue(records(tabOf(read, "Calls Due"))),
    nrl: parseNotResponding(records(tabOf(read, "Not Responding"))),
    tv: parseToVerify(records(tabOf(read, "To Verify"))),
    log: parseLog(records(tabOf(read, "Call Log"))),
    refreshed: refreshedOf(tabOf(read, "How to use")?.rows ?? []),
    notice: "",
  };
}

/**
 * Vendor call list – the purchase team's daily call list, as in reference/khg-apps/call-list.html. "Save result"
 * writes the Call Log (components/khg/apps/call-list/actions.ts, rule L9); nothing is sent.
 */
export default async function App() {
  const [data, perms] = await Promise.all([load(), khgPerms()]);
  return (
    <KhgPermsProvider value={perms}>
      <div className={`khg-calllist ${geist.variable}`}>
        <CallList
          data={data}
          saved={<ServerTable name="khg-call-log" machineCode="KGP" />}
        />
      </div>
    </KhgPermsProvider>
  );
}

import { Figtree } from "next/font/google";
import { records, tabOf } from "@/lib/khg/live";
import { liveTabs } from "@/lib/khg/live-read";
import {
  HEADER,
  TABS,
  dataOf,
  messageOf,
  sheetDate,
} from "@/lib/khg/apps/extruder-assembly";
import { KhgPermsProvider } from "../perms";
import { khgPerms } from "@/lib/khg/guard";
import { Tracker } from "./tracker";
import "./style.css";

// The app keeps its own font (docs/khg-apps-rules.md section 7): Figtree 400 / 600 / 800, on the wrapper only.
const figtree = Figtree({
  variable: "--font-figtree",
  weight: ["400", "600", "800"],
  subsets: ["latin"],
});

/**
 * Extruder assembly – the claude.ai app (reference/khg-apps/extruder-assembly.html) inside the dashboard, same look.
 * Read only: the EXTRUDER sheet live (Tracker, Items Required, Discussion Notes, Responsible Person Master); Save is
 * shown but switched off. A failed read shows the reader's reason line and the app with no rows.
 */
export default async function App() {
  const [read, perms] = await Promise.all([
    liveTabs("EXTRUDER", Object.values(TABS)),
    khgPerms(),
  ]);
  const data = dataOf({
    tracker: records(tabOf(read, TABS.tracker)),
    items: records(tabOf(read, TABS.items)),
    notes: records(tabOf(read, TABS.notes)),
    people: records(tabOf(read, TABS.people)),
  });
  return (
    <KhgPermsProvider value={perms}>
      <div className={`khg-extruder ${figtree.variable}`}>
        <header>
          <h1>{HEADER.title}</h1>
          <p>{HEADER.sub}</p>
        </header>
        <Tracker
          data={data}
          message={messageOf(read, data)}
          today={sheetDate(new Date())}
        />
      </div>
    </KhgPermsProvider>
  );
}

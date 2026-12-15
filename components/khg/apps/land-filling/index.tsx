import { Geist } from "next/font/google";
import { connection } from "next/server";
import { build, LF_TABS, WALL_TABS } from "@/lib/khg/apps/land-filling";
import { liveTabs } from "@/lib/khg/live-read";

/** Reads both sheets live (cached at most 30 s by the reader). Never throws. */
async function loadLandfill() {
  const [lf, wall] = await Promise.all([liveTabs("LANDFILL", Object.values(LF_TABS)), liveTabs("WALL", Object.values(WALL_TABS))]);
  return build(lf, wall, new Date());
}
import { LandfillApp } from "./app";
import "./style.css";

// Land filling and barricading (Cable mfg unit new 3.5) – the claude.ai app inside the dashboard, same look
// (docs/khg-apps-rules.md sections 6, 7). The app's own face: Geist 400 / 500 / 700, on the wrapper only.
const geist = Geist({ variable: "--font-khg-landfill", weight: ["400", "500", "700"], subsets: ["latin"] });

/** Read only: the LANDFILL and WALL sheets, live. A sheet that cannot be read shows its reason line and no rows. */
export default async function App() {
  await connection(); // today's date and the live read belong to the request, not to a prerender
  const load = await loadLandfill();
  return (
    <div className={`khg-landfill ${geist.variable}`}>
      <LandfillApp {...load} />
    </div>
  );
}

// Sub-heads of the "Cable mfg unit new" tab (Puja, 14-Dec-26), in her order; each page shows its section of the MD's
// brief "Cable Manufacturing unit New" (lib/khg-unit/data.ts, `no` = the brief's section number). Pure.
import type { IconName } from "../nav.ts";

export type KhgSection = { slug: string; label: string; no: string; icon: IconName };

export const KHG_SECTIONS: readonly KhgSection[] = [
  { slug: "capital-goods", label: "Capital goods purchase", no: "4.1", icon: "inbox" },
  { slug: "shed-layout", label: "Shed A/B/C layout", no: "3.1", icon: "layers" },
  { slug: "cranes", label: "Cranes", no: "3.2", icon: "wrench" },
  { slug: "lintu-shed", label: "Lintu shed", no: "3.4", icon: "home" },
  { slug: "land-filling", label: "Land filling and barricading", no: "3.5", icon: "file-text" },
  { slug: "drum-cages", label: "Drum storage cages", no: "3.6", icon: "cylinder" },
  { slug: "extruder-assembly", label: "Extruder assembly", no: "3.3", icon: "factory" },
  { slug: "call-list", label: "Call list", no: "4.2", icon: "user-check" },
];

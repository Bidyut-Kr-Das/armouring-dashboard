// Input of the Card No. 3 planner (plan.ts): the same shape as data.py in KGP_Card_No3_Reference_Logic.zip.
// Balances are SFG line balances (PLANNER_LOGIC.md section 0); machines per order are the routes (routes.csv);
// The md block holds only general switches (rule sets in force, machines "not to run"). MD 22-Dec-26: no party, order
// number or date ever goes in here or in the planner – priority comes only from Club & Run (lot run order, then the
// order inside the lot); a lot's start date is "RM ready: DD-Mon-YY" in its Club & Run remarks (lotReady).

/** A core size of an LT order: type (FULL / HALF / MSGR / LIGHTING), size ("300 sq mm"), cores per cable km,
 *  conductor balance, insulation balance (core km), conductor BOM, insulation BOM, SFG conductor name (MD 10-Dec-26: shape, taping). */
export type LtPart = [t: string, sz: string, r: number, balC: number, balI: number, bomC: string | null, bomI: string | null, cn?: string];

export type LtOrder = {
  k: string; po: string; mc: string; party: string; cable: string; lot: string;
  /** Order inside its lot (Club & Run run order in lot). */
  inLot?: number;
  /** Big cable (laying 5 km/day, armouring 7 km/day) or small. */
  big: boolean;
  parts: LtPart[];
  /** Laying, inner sheath, armouring and outer sheath balances (km). */
  L: number; N: number; A: number; F: number;
  /** Conductor machine, per core type where it differs (pcond); insulation machine (default Extruder 22). */
  cond?: string; pcond?: Record<string, string>; insm?: string;
  /** Order date (YYYY-MM-DD), shown only – never used to rank (priority is Club & Run's). */
  odate?: string;
  /** Cores per cable (3.5 for 3.5 core). */
  cores?: number;
  /** Laying machine (Laying 5 / Laying 7 / DT-9 / ABC), sheath extruder, armour type. */
  lay?: string; sh?: string; arm: string;
  bomL?: string | null; bomN?: string | null; bomA?: string | null; bomF?: string | null;
  /** Insulation compound (XLPE / PVC). */
  ins?: string;
  taped?: boolean;
  /** AB cable; oc = BOM of the PVC outer core per core type. */
  abc?: boolean; oc?: Record<string, string>;
  route?: string;
};
export type HtOrder = {
  k: string; po: string; mc: string; party: string; cable: string; lot: string; inLot?: number;
  kv: number; sz: string; C: number; I: number; bomC?: string | null; bomI: string | null;
  /** SFG conductor name. */
  cn?: string;
};
export type AcsrOrder = {
  k: string; po: string; mc: string; party: string; cable: string; lot: string; inLot?: number;
  bal: number; m: string; bom: string;
  /** FG drum size and metres per drum (RAW MATERIALS REQUIREMENT sheet). */
  drum: string; mpd: number;
};

/** General switches only (MD 22-Dec-26): never a party, an order number or a date. */
export type No3Md = {
  /** MD rule update 10-Dec-26 in force (MS-11 / MS-19, wires from IS 8130, DT-9). Off for Card No. 3 as issued. */
  dec10?: boolean;
  /** MD rule 11-Dec-26 (A–L) in force: armour size campaign, stock limits, no idle machine, MS-11 / MS-19 capacities. */
  dec11?: boolean;
  /** MD rule 11-Dec-26 (L): the only machines that stop – the MD marked them "not to run". No breakdown is assumed. */
  notToRun?: string[];
  /** MD rule 11-Dec-26 I (no idle machine). MD 22-Dec-26: false = off until he decides (strict Club & Run order). */
  ruleI?: boolean;
};

/** A covered conductor order (MD 17-Dec-26): stranding balance C, insulation balance I (km), their BOMs. */
export type CcOrder = { k: string; po: string; mc: string; party: string; cable: string; lot: string; C: number; I: number; bomS: string | null; bomI: string | null };

export type No3Input = {
  dataTime: string;
  bom: Record<string, [material: string, kgPerKm: number][]>;
  lotRun: Record<string, number>;
  lt: LtOrder[];
  ht: HtOrder[];
  /** Lot → first day (YYYY-MM-DD) its conductor / stranding may be planned: "RM ready: DD-Mon-YY" in Club & Run lot remarks. */
  lotReady?: Record<string, string>;
  acsr: AcsrOrder[];
  men: Record<string, number | string>;
  md: No3Md;
  cc?: CcOrder[];
};

/** Card No. 3 as issued (rule sets of 10 / 11-Dec-26 off). */
export const CARD3_MD: No3Md = {};

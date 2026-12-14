// Shared types for the Tenders app <-> Club & Run link.
// Laser cable / conductor business only (GMD, Ceebuild, UIC are separate and never linked here).

/** One won order line on the Tenders side (from the ERP contract dump). */
export type TenderOrder = {
  contractVrNo: string;      // ERP contract no, e.g. S326Y-00005
  itemCode?: string;         // ERP item code, e.g. FA1100006
  poNo?: string;             // client PO no (Party Ref No)
  quotationNo?: string;      // e.g. LD258-00001
  docketNo?: string;         // ENQ-nnnnn-yy-yy
  utility?: string;
  customer?: string;
  orderedQty?: number;
  scheduleEnd?: string;      // ISO date, contract delivery schedule end
};

/** One production plan row on the Club & Run side (field names set by the adapter). */
export type PlanRow = {
  planRef: string;           // Club & Run's own row id / plan no
  contractNo?: string;
  itemCode?: string;
  poNo?: string;
  quotationNo?: string;
  docketNo?: string;
  customer?: string;
  plannedQty?: number;
  status?: string;           // free text from Club & Run, e.g. "In production"
  plannedDate?: string;      // ISO
  actualDate?: string;       // ISO, completion / dispatch-ready date
  producedQty?: number;
};

/** Dispatched quantity per contract + item, summed from Supply history invoices. */
export type Dispatch = { contractVrNo: string; itemCode?: string; dispatchedQty: number; lastBillDate?: string };

export type LinkMethod = 'contract' | 'po' | 'quotation' | 'docket' | 'candidate' | 'manual';
export type Confidence = 'high' | 'candidate' | 'confirmed';

export type Link = {
  orderKey: string;          // contractVrNo|itemCode
  planRef: string;
  method: LinkMethod;
  confidence: Confidence;
  note?: string;
};

export type MatchResult = {
  links: Link[];             // high-confidence automatic links
  candidates: Link[];        // need a person to confirm
  unmatchedOrders: TenderOrder[];
  unmatchedPlans: PlanRow[];
};

export type OrderStatus = {
  orderKey: string;
  docketNo?: string;
  contractVrNo: string;
  itemCode?: string;
  customer?: string;
  orderedQty?: number;
  plans: { planRef: string; status?: string; plannedQty?: number; producedQty?: number; plannedDate?: string; actualDate?: string }[];
  plannedQty: number;
  producedQty: number;
  dispatchedQty: number;
  scheduleEnd?: string;
  state: 'no-plan' | 'planned' | 'in-production' | 'produced' | 'dispatched';
  lateDays: number;          // days past schedule end while not fully dispatched; 0 if on time
  flags: string[];
};

export type Role = 'viewer' | 'planner' | 'admin';
export type User = { id: string; role: Role };

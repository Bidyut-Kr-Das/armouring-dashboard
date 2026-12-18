// Award watch (user, 17-Dec-26): its word lists, the first awards (checked by hand against their sources) and the search prompts. Pure.
export const AWARDS_KEY = "market_awards";
/** The tenders we quoted for and who won them (lib/marketing/tender-winners.ts). */
export const TENDERS_KEY = "market_tender_winners";
/** An enquiry this many days older than the award still counts as the same project's (asked at the bid stage). */
export const AWARD_LOOK_BACK = 180;
export const SEGMENTS = ["Distribution EPC", "Transmission EPC", "Solar and wind", "Railway and metro", "Industry and data centre", "Real estate", "Competitors' customers", "Hospitals and institutions", "Consultants", "Direct cable tenders", "Dealer and small buyer"] as const;
export type Segment = (typeof SEGMENTS)[number];
export const AWARD_CHECKS = ["To check", "Confirmed", "Not relevant"] as const;
export const FOLLOW_UPS = ["To contact", "Contacted", "Enquiry received", "Not for us"] as const;

export type Award = {
  id: string; contractor: string; segment: string; utility: string | null; project: string | null; state: string | null; scope: string | null; tender_no: string | null; consultant: string | null; contact: string | null; last_date: string | null; value_cr: number | null; award_date: string; link: string | null;
  party_words: string | null; utility_words: string | null; check: string; follow_up: string | null; owner: string | null; cable_from: string | null; remark: string | null; found_by: string | null;
};
const a = (id: number, contractor: string, utility: string, value_cr: number, award_date: string, project: string, party_words: string, utility_words: string, link: string, o: Partial<Award> = {}): Award => ({
  id: String(id), contractor, segment: "Distribution EPC", utility, project, value_cr, award_date, link, party_words, utility_words, state: null, scope: null, tender_no: null, consultant: null, contact: null, last_date: null, check: "Confirmed", follow_up: "To contact", owner: null, cable_from: null, remark: null, found_by: "Claude", ...o });

export const AWARD_SEED: Award[] = [
  a(1, "Rajesh Power Services", "DGVCL", 1628.74, "2026-11-05", "11/22 kV HT and LT overhead lines to underground cable, SI Scheme, 24 months", "rajesh power", "dgvcl, dakshin gujarat", "https://powerpeakdigest.com/rajesh-power-rs-1628-74-crore-order-gujarat/",
    { cable_from: "Diamond Power: Rs 195.48 crore, 11 kV, PGVCL projects (Aug 2026)", remark: "The date is the announcement's" }),
  a(2, "Cabcon India", "MSEDCL", 518.8, "2026-11-23", "Distribution infrastructure and system strengthening, Kalyan Zone", "cabcon", "msedcl, maharashtra", "https://powerpeakdigest.com/cabcon-india-wins-msedcl-distribution-contract/",
    { remark: "Makes aluminium conductor and power cable itself: ask only for what it buys out. The date is the announcement's" }),
  a(3, "SUGS Lloyd (for Marshal Enterprises)", "PSPCL", 213.48, "2026-09-21", "RDSS LT and HT loss reduction, Moga and Pathankot districts, 15 months", "sugs, marshal enterprises", "pspcl, punjab", "https://solarquarter.com/2026/09/24/sugs-lloyd-secures-inr-213-48-crore-punjab-power-distribution-contract-under-rdss/"),
  a(4, "Viviana Power Tech", "DHBVN", 124, "2026-11-18", "11 kV feeders, Badshahpur, Gurugram Circle-2, RDSS, 15 months", "viviana", "dhbvn, dakshin haryana, gurugram, gurgaon", "https://powerpeakdigest.com/viviana-power-tech-wins-dhbvnl-rdss-contract/"),
  a(5, "Advait Energy Transitions", "DGVCL", 131.58, "2026-11-03", "11/22 kV overhead to underground cable, Bardoli and Vyara divisions, SI Scheme", "advait", "dgvcl, dakshin gujarat", "https://powerpeakdigest.com/advait-energy-rs-131-58-crore-cabling/"),
  a(6, "Swastika Infra", "MSEDCL", 615.76, "2026-10-07", "Distribution infrastructure and system strengthening, Bhandup Zone, ADB funded, 24 months", "swastika infra", "msedcl, maharashtra", "https://powerpeakdigest.com/swastika-infra-rs615-crore-msedcl-order/"),
  a(7, "Polite Powertech", "PGVCL / UGVCL", 116.49, "2026-09-21", "Underground 11 kV cabling, Bhavnagar and Ahmedabad", "polite", "pgvcl, ugvcl, paschim gujarat, uttar gujarat", "https://powerpeakdigest.com/diamond-power-rs-116-crore-gujarat-cable-order/",
    { cable_from: "Diamond Power: Rs 116.49 crore, 655 km of 11 kV XLPE (Sep 2026)", remark: "Value and date are of its cable order, not of the project" }),
];

const PRODUCTS = "LT and HT power cable (PVC, XLPE, up to 33 kV and above), aerial bunched cable, covered conductor, bare conductor (ACSR, AAAC, AL-59, HTLS), control and railway signalling / quad cable";
/** Its product filter and first states (MARKET_INTELLIGENCE_MANAGER, sections 3 and 5; user, 17-Dec-26). */
const KEEP = "power cable, XLPE or armoured cable, underground cabling, ACSR / AAAC / AL-59 / HTLS / covered conductor, AB cable, control or signalling cable, line construction, RDSS, feeder bifurcation, loss reduction, substation or electrification works";
/** Laser does not make very small lots: what is left out of the search (to be confirmed by Puja). */
const SMALL = "Leave out small work: a project under about Rs 25 crore, or a cable purchase stated to be under about Rs 25 lakh or 5 km.";
const WON_BY: Partial<Record<Segment, string>> = { "Hospitals and institutions": "the hospital, institution or body that is building", Consultants: "the consultant appointed", "Direct cable tenders": "the company or body that floated the tender" };
const FIRST = "Odisha, West Bengal, Gujarat, Kerala, Andhra Pradesh, POWERGRID and the railways";
/** What to look for in each segment: the first public sign that cable will be bought. */
export const SIGNALS: Record<Segment, { look: string; where: string }> = {
  "Distribution EPC": { look: "contracts (letters of award, work orders) won for power distribution: RDSS, underground cabling, feeder separation, covered conductor, system strengthening", where: "BSE and NSE order filings, state discom tender results (GeM, nProcure, state e-tender portals), power sector news" },
  "Transmission EPC": { look: "contracts won for transmission lines, reconductoring, substations and underground EHV or 33 kV cable", where: "BSE and NSE order filings, POWERGRID and state transco awards, TBCB results (RECPDCL, PFCCL)" },
  "Solar and wind": { look: "winners of solar, wind, hybrid and battery storage auctions, and the EPC contractors they appoint", where: "SECI, NTPC, NHPC, SJVN and state auction results, BSE and NSE filings, Mercom India" },
  "Railway and metro": { look: "contracts won for railway electrification, traction substations, signalling, metro electrical and mechanical packages", where: "RVNL, IRCON, RITES, metro rail corporations, BSE and NSE order filings" },
  "Industry and data centre": { look: "new plants, expansions and data centres with capital expenditure of about Rs 500 crore or more: the owner, the place, the engineering consultant and the EPC contractor", where: "BSE and NSE filings, state investment approvals, PARIVESH environmental clearance agendas and minutes, business news" },
  "Real estate": { look: "large townships, commercial towers, IT parks and their electrical contractors", where: "state RERA project registrations, developers' filings, electrical contract awards" },
  "Competitors' customers": { look: "buyers that gave cable or conductor orders to other Indian makers (Polycab, KEI, Havells, RR Kabel, Finolex, Apar, Diamond Power, Universal, Gloster, Dynamic, Paramount, Cords, V-Marc and the makers of Delhi-NCR, Bhiwadi and Haridwar). The buyer is the entry, not the maker", where: "the makers' BSE and NSE order filings, investor presentations and prospectuses, CRISIL, ICRA and CARE rating reports (they name main customers), utilities' purchase order lists" },
  "Hospitals and institutions": { look: "new or expanding hospitals, medical colleges, universities, airports, hotels and government campuses: the owner, the place, the electrical (MEP) or project management consultant and the contractor", where: "HITES, HLL, CPWD, NBCC, state medical corporations and public works departments, AIIMS and university tender pages, hospital groups' BSE and NSE filings, business news" },
  "Consultants": { look: "appointments of project management, engineering (EPCM) and electrical (MEP) consultants for new plants, hospitals, campuses, metros and buildings; the consultant writes the list of approved cable makes", where: "letters of award and tender results for consultancy work, the consultants' own project pages and filings (MECON, EIL, TCE, RITES, WAPCOS, Dastur, Desein and others), business news" },
  "Direct cable tenders": { look: "tenders and purchase enquiries for power cable or conductor floated by companies themselves: steel, cement, mining, refinery, port, power plant, hospital and government bodies, still open or opened lately", where: "the companies' own tender and purchase pages (SAIL, Coal India, NTPC, NMDC, ONGC, IOCL, BHEL, ports, airports), GeM, CPPP and state e-tender portals" },
  "Dealer and small buyer": { look: "open requirements for cable or conductor by dealers, electrical contractors and small factories", where: "IndiaMART and TradeIndia buy-leads, state electrical inspectorates' licensed contractor lists, dealer associations" },
};

/** The search prompt of one segment; its answer is a JSON list (readReply). */
export function searchPrompt(segment: Segment, today: string, days: number): string {
  const s = SIGNALS[segment], buyers = segment === "Competitors' customers";
  return `You are the market desk of an Indian maker of ${PRODUCTS}. Today is ${today}.

Find ${s.look}, announced in India in the last ${days} days. Look in: ${s.where}; also CPPP and state e-procurement award results, utility and PSU award notices, power sector news (T&D India, Power Line, ET EnergyWorld) and the winners' own websites. Search ${FIRST} first, then the rest of India.

Keep a project only if its title, category or scope mentions ${KEEP}${segment === "Industry and data centre" || segment === "Real estate" || segment === "Solar and wind" || segment === "Hospitals and institutions" || segment === "Consultants" ? ", or it is a new plant, park or building that will be cabled" : ""}. ${SMALL} Leave out work that is only civil, meters, transformers, software or operation and maintenance${buyers ? "" : ", and orders won by cable makers for supplying cable"}.

Rules:
- Every entry needs a source you opened, with its full web address. No source, no entry.
- Never guess. A value, date or client the source does not give is null.
- One entry per award. Value in Rs crore.

Answer with only a JSON list, nothing before or after it:
[{"contractor": "${buyers ? "the buyer of the cable, never the cable maker" : WON_BY[segment] ?? "company that won, or the owner of the new plant"}", "utility": "client or utility, its short name if it has one", "project": "name and place in one line", "state": "state", "scope": "cable / conductor scope in words, with the quantity if the source states it, else null", "tender_no": "tender or LOA number or null", "value_cr": 123.45, "award_date": "YYYY-MM-DD, the date of the award, announcement or tender notice", "last_date": "YYYY-MM-DD, last date to submit a tender, else null", "consultant": "engineering, electrical or project consultant, if the source names it, else null", "contact": "purchase or project department with the office phone or email the source prints, never a person's name, else null", "link": "https://...", "cable_from": "${buyers ? "the cable maker that got the order, with value and km" : "cable maker already chosen, if the source says so, else null"}"}]`;
}

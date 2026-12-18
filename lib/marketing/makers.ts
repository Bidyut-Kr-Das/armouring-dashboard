// The cable and conductor makers whose own public websites the backend reads for whom they supplied (user, 17-Dec-26). Pure.
// Add a maker here: the site, and pages known to hold its supply list or certificates (`start`), if any.
export const SUPPLIES_KEY = "maker_supplies";
export const SUPPLIES_STATE_KEY = "maker_supplies_state";
export type Maker = { name: string; site: string; country: string; start?: string[] };
const IN = "India";
export const MAKERS: readonly Maker[] = [
  { name: "KEI Industries", site: "https://www.kei-ind.com/", country: IN, start: ["https://www.kei-ind.com/wp-content/uploads/2020/01/KEI_Company_Profile.pdf"] },
  { name: "Sanjay Conductors", site: "https://sanjayconductors.com/", country: IN, start: ["https://sanjayconductors.com/quality-standards/"] },
  { name: "Polycab", site: "https://polycab.com/", country: IN },
  { name: "Apar Industries", site: "https://apar.com/", country: IN },
  { name: "Diamond Power", site: "https://dicabs.com/", country: IN },
  { name: "Dynamic Cables", site: "https://www.dynamiccables.co.in/", country: IN },
  { name: "Gloster Cables", site: "https://www.glostercables.com/", country: IN },
  { name: "Universal Cables", site: "https://www.unistar.co.in/", country: IN },
  { name: "Havells", site: "https://www.havells.com/", country: IN },
  { name: "Paramount Communications", site: "https://www.paramountcables.com/", country: IN },
  { name: "Cords Cable", site: "https://www.cordscable.com/", country: IN },
  { name: "V-Marc", site: "https://www.v-marc.com/", country: IN },
  { name: "RR Kabel", site: "https://www.rrkabel.com/", country: IN },
  { name: "Finolex Cables", site: "https://finolex.com/", country: IN },
  { name: "Lumino Industries", site: "https://www.luminoindustries.com/", country: IN },
  { name: "Gupta Power", site: "https://www.guptapower.com/", country: IN },
  { name: "JSK Industries", site: "https://www.jskindustries.com/", country: IN },
  { name: "Ducab", site: "https://www.ducab.com/", country: "UAE" },
  { name: "Elsewedy Electric", site: "https://www.elsewedyelectric.com/", country: "Egypt" },
  { name: "Riyadh Cables", site: "https://www.riyadh-cables.com/", country: "Saudi Arabia" },
  { name: "Saudi Cable", site: "https://www.saudicable.com/", country: "Saudi Arabia" },
  { name: "Midal Cables", site: "https://www.midalcable.com/", country: "Bahrain" },
  { name: "Alfanar", site: "https://www.alfanar.com/", country: "Saudi Arabia" },
];
/** One supply as a maker's page or certificate states it. */
export type Supply = {
  maker: string; buyer: string; buyer_words: string; kind: string | null; country: string | null; product: string | null; qty_km: number | null; value: string | null; year: number | null; project: string | null; order_no: string | null;
  certificate: boolean; office: string | null; designation: string | null; phone: string | null; email: string | null; link: string; found_on: string;
};

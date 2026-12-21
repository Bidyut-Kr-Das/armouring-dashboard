// Laser Tender = a government utility, railway, PSU or GeM tender in which Laser itself bids (lib/tender/enquiry-type.ts).
// Puja, 21-Dec-26: these are never allocated by the rule and never followed up on WhatsApp (status asks, target asks).

/** The type as typed on the enquiry or the Smartsheet row says Laser Tender. */
export const isLaserTender = (...types: (string | null | undefined)[]) => types.some((v) => (v ?? "").trim().toLowerCase().replace(/\s+/g, " ") === "laser tender");

/** SQL: the enquiry row `e` or the Smartsheet row `t` is typed Laser Tender. */
export const LASER_TENDER_SQL = (e = "e", t = "t") =>
  `(lower(regexp_replace(btrim(coalesce(${e}.enquiry_category, '')), '\\s+', ' ', 'g')) = 'laser tender' OR lower(regexp_replace(btrim(coalesce(${t}."tenderPurchase", '')), '\\s+', ' ', 'g')) = 'laser tender')`;

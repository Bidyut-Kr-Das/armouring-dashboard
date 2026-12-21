// HR > Recruitment (user, 21-Dec-26): the sheet's free-written values into a few fixed words, so the columns filter and the
// badges colour. What a value says beyond its word (a date, who called) goes to a remark. Pure: tests/hr/normalize.test.ts.

/** Call status: how the call went. */
export const CALL_STATUSES = [
  "INTERESTED", "WALK IN", "ONLINE", "NOT CONFIRMED YET", "COMPANY PROFILE TO BE SENT", "JD TO BE SENT", "COULD NOT CONNECT",
  "WRONG NUMBER", "NOT INTERESTED", "DIFFERENT PRODUCT LINE", "CANT RELOCATE", "DISTANCE", "NOT SUITABLE", "OTHER",
] as const;

/** Status: where the candidate stands. */
export const HR_STATUSES = [
  "PENDING CALL", "INTERESTED, NOT SCHEDULED", "SCHEDULED", "INTERVIEWED", "ON HOLD", "STANDBY", "SELECTED", "JOINED",
  "NOT ANSWERING", "NO SHOW", "NOT INTERESTED", "NOT SUITABLE", "REJECTED",
] as const;

// First match wins: the "not ..." words before the plain ones they contain.
const CALL_RULES: [RegExp, (typeof CALL_STATUSES)[number]][] = [
  [/different product/i, "DIFFERENT PRODUCT LINE"],
  [/not\s*(much\s*)?interest|don'?t want|not want|wfh|work from home/i, "NOT INTERESTED"],
  [/wrong number/i, "WRONG NUMBER"],
  [/could not connect|not connect|not received|no response|not respond|out of network|network|switch(ed)?\s*off|not reachable/i, "COULD NOT CONNECT"],
  [/relocat/i, "CANT RELOCATE"],
  [/distance/i, "DISTANCE"],
  [/not suitable|under\s*graduate/i, "NOT SUITABLE"],
  [/company profile/i, "COMPANY PROFILE TO BE SENT"],
  [/\bjd\b/i, "JD TO BE SENT"],
  [/not confirm|will confirm|waiting|not available for walk/i, "NOT CONFIRMED YET"],
  [/online|zoom|virtual|vertual/i, "ONLINE"],
  [/walk.?in/i, "WALK IN"],
  [/interest|available on/i, "INTERESTED"],
];

const STATUS_RULES: [RegExp, (typeof HR_STATUSES)[number]][] = [
  [/not interest/i, "NOT INTERESTED"],
  [/not suitable|not confident/i, "NOT SUITABLE"],
  [/reject/i, "REJECTED"],
  [/not attended|no show/i, "NO SHOW"],
  [/on hold/i, "ON HOLD"],
  [/standby/i, "STANDBY"],
  [/pending call/i, "PENDING CALL"],
  [/not scheduled|interview later|not available for interview/i, "INTERESTED, NOT SCHEDULED"],
  [/not answer|not connect|switch(ed)?\s*off|not available/i, "NOT ANSWERING"],
  [/selected/i, "SELECTED"],
  [/joined/i, "JOINED"],
  [/scheduled/i, "SCHEDULED"],
  [/interviewed/i, "INTERVIEWED"],
];

const clean = (v: string | null | undefined) => (v ?? "").replace(/\s+/g, " ").trim();
const same = (a: string, b: string) => a.replace(/[^a-z]/gi, "").toUpperCase() === b.replace(/[^a-z]/gi, "").toUpperCase();

/**
 * A call status as one of CALL_STATUSES, and what it said beyond that word ("Interested 15-Dec-2021" -> INTERESTED with the
 * remark kept as written). A word that is only the status in other letters ("Walk in") leaves no remark.
 */
export function normalizeCallStatus(raw: string | null | undefined): { callStatus: string | null; callRemark: string | null } {
  const text = clean(raw);
  if (!text) return { callStatus: null, callRemark: null };
  const status = CALL_RULES.find(([re]) => re.test(text))?.[1] ?? "OTHER";
  return { callStatus: status, callRemark: same(text, status) ? null : (raw ?? "").trim() };
}

/** A status as one of HR_STATUSES; one we cannot read stays as written (upper case), so nothing is lost. */
export function normalizeStatus(raw: string | null | undefined): string | null {
  const text = clean(raw);
  if (!text) return null;
  return STATUS_RULES.find(([re]) => re.test(text))?.[1] ?? text.toUpperCase();
}

const lakhs = (n: number) => (Math.round(n * 100) / 100).toString();

/**
 * A salary in lakhs a year, as a bare number ("INR 3.0 L", "3L", "7.50 LPA" -> "3", "3", "7.5"); "20K" is 20 thousand a
 * month (WorkIndia) -> "2.4"; a bare number of 1000 or more is rupees a month; a range keeps both ends ("25L - 26L" -> "25-26");
 * zero is not given (null). Anything else stays as written.
 */
export function normalizeSalary(raw: string | null | undefined): string | null {
  const text = clean(raw);
  if (!text) return null;
  const one = (s: string): number | null => {
    const m = /^(?:INR|RS\.?|₹)?\s*([\d,]*\.?\d+)\s*(L|LPA|LAKHS?|LACS?|K)?\s*(?:PA|P\.A\.)?$/i.exec(s.trim());
    if (!m) return null;
    const n = Number(m[1].replace(/,/g, ""));
    if (!Number.isFinite(n)) return null;
    if (m[2]?.toUpperCase() === "K") return (n * 12) / 100;
    if (!m[2] && n >= 1000) return (n * 12) / 100000;
    return n;
  };
  const range = text.split(/\s*(?:-|–|to)\s*/i);
  if (range.length === 2) {
    const [a, b] = range.map(one);
    if (a !== null && b !== null) return `${lakhs(a)}-${lakhs(b)}`;
  }
  const n = one(text);
  if (n === null) return text;
  return n === 0 ? null : lakhs(n);
}

/** Work experience in months ("7Y 6 M", "10y", "1.5Y", "12 Years", "4y 6m", "13+ yrs", a bare "8" = years); null when unreadable. */
export function experienceMonths(raw: string | null | undefined): number | null {
  const text = clean(raw);
  if (!text) return null;
  // "13+ yrs" counts as 13 years; a leading number with no unit ("8", "0 (fresher)") is years
  const years = /(\d+(?:\.\d+)?)\s*\+?\s*(?:y|yr|yrs|years?|yeasr)\b/i.exec(text) ?? /^(\d+(?:\.\d+)?)\+?(?=\s|\(|$)/.exec(text);
  const months = /(\d+)\s*(?:m|mon|months?)\b/i.exec(text);
  if (!years && !months) return null;
  const total = Math.round(Number(years?.[1] ?? 0) * 12) + Number(months?.[1] ?? 0);
  return total >= 0 && total <= 720 ? total : null;
}

/** Months as the page shows them: "7 y 6 m", "8 y", "5 m". */
export const showExperience = (months: number) => [months >= 12 && `${Math.floor(months / 12)} y`, months % 12 && `${months % 12} m`].filter(Boolean).join(" ") || "0 m";

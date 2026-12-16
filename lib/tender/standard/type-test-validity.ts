// How long a type test report counts (user, 16-Dec-26): 5 years from its issue. A report that was valid when CEA extended validity for
// Covid is considered for 2 more years, only with that letter enclosed. The letter (CEA-PS-14-80/1/2019-PSETD, 17-09-2021) itself says
// "valid up to 30-09-2022" for reports that could not be re-validated since 23-03-2020, so the longer reading is the client's to accept.
export const COVID_LETTER = {
  date: "2021-09-17", since: "2020-03-23", name: "CEA letter of 17-09-2021 (Covid extension of type test validity)",
  url: "https://cea.nic.in/notification/extension-of-validity-date-of-type-test-certificate-up-to-30-09-2022-and-amendment-to-ceas-guidelines-for-the-validity-period-of-type-tests-conducted-on-major-electrical-equipment/?lang=en",
};
const YEARS = 5, COVID_YEARS = 2;

/** "YYYY-MM-DD" moved by whole years (29 Feb becomes 28 Feb). */
const addYears = (day: string, n: number) => {
  const d = `${Number(day.slice(0, 4)) + n}${day.slice(4)}`;
  return d.endsWith("-02-29") && new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) !== d ? `${d.slice(0, 8)}28` : d;
};
const dayBefore = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

/** The last valid day without and with the Covid extension ("" when the extension does not apply). No issue date: the ledger's own expiry. */
export function validity(issued: string | null, expire: string | null): { till: string | null; covidTill: string | null } {
  const till = issued ? dayBefore(addYears(issued, YEARS)) : expire;
  const covered = !!till && till >= COVID_LETTER.since && (issued ?? dayBefore(addYears(till, -YEARS))) <= COVID_LETTER.date;
  return { till, covidTill: covered ? addYears(till, COVID_YEARS) : null };
}

export type Standing = "Valid" | "Valid only with Covid letter" | "Expired" | "No date";
export function standing(v: { till: string | null; covidTill: string | null }, on: string): Standing {
  if (!v.till) return "No date";
  return v.till >= on ? "Valid" : v.covidTill && v.covidTill >= on ? "Valid only with Covid letter" : "Expired";
}

// npm run import:hr-candidates [-- --dry]
// Copies Laser's candidates (CATEGORY-B = LASER) from the CANDIDATE PROFILES sheet's MAIN SHEET tab into hr_candidate
// (lib/hr/candidates.ts), with the CV link on each Name cell as its first attachment. Read with the app's service account
// (GOOGLE_SERVICE_ACCOUNT_EMAIL / _KEY; the sheet is shared with it). No sync (user, 21-Dec-26): a row already copied (same
// sheet row) is left as it is, so edits made on the page are never overwritten; run again only to add rows new in the sheet.
// --dry only counts. Needs DATABASE_URL.
import { google } from "googleapis";
import { dbFor } from "../lib/db.ts";
import { CANDIDATE_SHEET, CANDIDATE_TAB, candidateFromRow, type CandidateRow } from "../lib/hr/candidates.ts";

for (const f of [".env.local", ".env"]) {
  try {
    process.loadEnvFile(f);
  } catch {}
}
const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
const key = process.env.GOOGLE_SERVICE_ACCOUNT_KEY?.replace(/\\n/g, "\n");
if (!process.env.DATABASE_URL || !email || !key) {
  console.error("DATABASE_URL, GOOGLE_SERVICE_ACCOUNT_EMAIL and GOOGLE_SERVICE_ACCOUNT_KEY must be set in .env");
  process.exit(1);
}
const dry = process.argv.includes("--dry");

const sheets = google.sheets({ version: "v4", auth: new google.auth.JWT({ email, key, scopes: ["https://www.googleapis.com/auth/spreadsheets.readonly"] }) });
const tab = `'${CANDIDATE_TAB}'`;
const [values, names] = await Promise.all([
  sheets.spreadsheets.values.get({ spreadsheetId: CANDIDATE_SHEET, range: `${tab}!A1:AZ`, valueRenderOption: "FORMATTED_VALUE" }),
  // the Name column's links (the CV): a whole-cell link or a link on part of its text
  sheets.spreadsheets.get({ spreadsheetId: CANDIDATE_SHEET, ranges: [`${tab}!H1:H`], fields: "sheets.data.rowData.values(hyperlink,textFormatRuns.format.link.uri)" }),
]);
const rows = values.data.values ?? [];
const linkCells = names.data.sheets?.[0]?.data?.[0]?.rowData ?? [];
const linkOf = (i: number) => {
  const c = linkCells[i]?.values?.[0];
  return c?.hyperlink ?? c?.textFormatRuns?.find((r) => r.format?.link?.uri)?.format?.link?.uri ?? null;
};

const header = rows[0] ?? [];
const candidates: CandidateRow[] = [];
for (let i = 1; i < rows.length; i++) {
  const c = candidateFromRow(rows[i], i + 1, header, linkOf(i));
  if (c) candidates.push(c);
}
const noDate = candidates.filter((c) => !c.scheduleDate && c.sheetData["SCHEDULE DATE"]).length;
console.log(`In the sheet: ${rows.length - 1} rows, ${candidates.length} Laser candidates, ${candidates.filter((c) => c.attachments.length).length} with a CV link`);
if (noDate) console.log(`${noDate} schedule dates are not a full date (e.g. no year): left blank, the text kept in sheet_data`);

if (!dry) {
  const client = dbFor("kgp");
  try {
    const { count } = await client.hrCandidate.createMany({
      data: candidates.map(({ scheduleDate, ...c }) => ({ ...c, scheduleDate: scheduleDate ? new Date(`${scheduleDate}T00:00:00Z`) : null })),
      skipDuplicates: true, // a sheet row already copied stays as edited
    });
    console.log(`Added ${count} candidates (${candidates.length - count} were already here)`);
  } finally {
    await client.$disconnect();
  }
}

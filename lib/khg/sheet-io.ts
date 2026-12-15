// The real sheet client of the write engine (lib/khg/write.ts): the app's Google service account with write scope, only
// the allow-listed sheets and tabs. Server only. Values go in as plain text (RAW): what a person typed can never run as
// a formula, and an e-mail address or phone number is stored exactly as given.
import "server-only";
import { google } from "googleapis";
import { KHG_SHEETS, type KhgSheet } from "./live.ts";
import { LOG, mayWrite, type SheetIO } from "./write.ts";

/** Can the server write at all? (No service account = every write control says "Not configured".) */
export const writeConfigured = () => !!process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL && !!process.env.GOOGLE_SERVICE_ACCOUNT_KEY;

const a1Col = (i: number) => {
  let s = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
};
const quoted = (tab: string) => `'${tab.replace(/'/g, "''")}'`;

/** The sheet client; throws on a sheet or tab that is not on the allow-list (the engine has refused it before). */
export function sheetIO(): SheetIO {
  if (!writeConfigured()) throw new Error("Not configured");
  const key = process.env.GOOGLE_SERVICE_ACCOUNT_KEY!.replace(/\\n/g, "\n");
  const auth = new google.auth.JWT({ email: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL, key, scopes: ["https://www.googleapis.com/auth/spreadsheets"] });
  const s = google.sheets({ version: "v4", auth });
  const check = (sheet: KhgSheet, tab: string) => {
    if (!mayWrite(sheet, tab) && !(sheet === LOG.sheet && tab === LOG.tab)) throw new Error(`${sheet} › ${tab} is not on the allow-list`);
  };
  return {
    async read(sheet, tab) {
      check(sheet, tab);
      const r = await s.spreadsheets.values.get({ spreadsheetId: KHG_SHEETS[sheet], range: quoted(tab), valueRenderOption: "FORMATTED_VALUE" });
      return (r.data.values ?? []).map((row) => row.map((c) => String(c ?? "")));
    },
    async write(sheet, tab, row, cells) {
      check(sheet, tab);
      if (!cells.length) return;
      // Plain text for everything a person typed (RAW: never a formula); a date or number cell the engine marked goes
      // in as typed (USER_ENTERED), so the sheet's own formulas (delay, balance) keep working. The engine only marks
      // values that are a plain number or a d-Mon-yy date.
      for (const [option, part] of [["RAW", cells.filter((c) => !c.entered)], ["USER_ENTERED", cells.filter((c) => c.entered)]] as const) {
        if (!part.length) continue;
        await s.spreadsheets.values.batchUpdate({
          spreadsheetId: KHG_SHEETS[sheet],
          requestBody: { valueInputOption: option, data: part.map((c) => ({ range: `${quoted(tab)}!${a1Col(c.col)}${row + 1}`, values: [[c.value]] })) },
        });
      }
    },
  };
}

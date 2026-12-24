// Moving drum purchase from the sheet to the app (guide of 23-Dec-26, section 8; docs/drum-purchase-cutover.md).
//
//   npm run cutover:drum-purchase                       dry run: reads the two sheets and the app, lists what the cutover
//                                                       would do. Writes nothing. Also runs before the migrations.
//   npm run cutover:drum-purchase -- --out=<file.json>  the same, with the full lists in a file (for Puja and Nilanjana to agree)
//   npm run cutover:drum-purchase -- --apply            the cutover: new requisitions, the sheet's later figures, opening
//                                                       orders; in one transaction. Then make the sheet view-only.
//   ... --apply --vendors                               also the vendor details of the DRUM INDENT sheet (never its rates)
//   ... --day=YYYY-MM-DD                                the cutover day (GRNs up to it are in the sheet's figures); default today
//
// The sheets ("Drum Requisition for delivery", "VENDOR'S DETAILS") are read with the app's service account and never
// written. Running --apply again makes nothing twice. There is no two-way sync: after the cutover the app owns the data.
import { writeFileSync } from "node:fs";
import { dbFor } from "../lib/db.ts";
import { plantToday } from "../lib/club/load.ts";
import { applyCutover, applyVendors, cutoverDryRun, readCutoverSheets, vendorDryRun } from "../lib/drum-purchase/cutover-run.ts";

for (const f of [".env.local", ".env"]) {
  try {
    process.loadEnvFile(f);
  } catch {}
}
const has = (k: string) => process.argv.includes(`--${k}`);
const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const day = arg("day") ?? plantToday();
if (!/^\d{4}-\d\d-\d\d$/.test(day) || Number.isNaN(Date.parse(day))) throw new Error(`--day=${day} is not a date (YYYY-MM-DD)`);
const apply = has("apply");
const db = dbFor("kgp"); // the drum purchase tables live in the main schema, with a plant column
const BY = "cutover";

const { rows, vendorRows } = await readCutoverSheets();
const open = rows.filter((r) => r.status !== "CLOSED" && r.approval !== "CANCELLED");
console.log(`Sheet: ${rows.length} requisition rows, ${open.length} not closed (${open.filter((r) => r.status === "PENDING").length} PENDING = ordered, ${open.filter((r) => !r.status).length} blank = not ordered).`);

const run = apply ? { plan: await applyCutover(db, rows, { day, by: BY }), migrated: true } : await cutoverDryRun(db, rows);
const p = run.plan;
const vendors = apply && has("vendors") ? await applyVendors(db, vendorRows, BY) : await vendorDryRun(db, vendorRows);

const list = (title: string, lines: string[]) => console.log(`\n${title}: ${lines.length}${lines.length ? `\n  ${lines.join("\n  ")}` : ""}`);
console.log(apply ? `\nCUTOVER DONE, day ${day}.` : `\nDRY RUN, nothing written${run.migrated ? "" : " (the drum order migrations are not applied to this database yet)"}. Cutover day would be ${day}.`);
list("New requisitions", p.create.map((c) => `#${c.reqNo}${c.sheetRef ? ` (sheet ${c.sheetRef})` : ""}: ${c.row.qty} × ${c.row.itemText} · ${c.row.plant} · ${c.row.status ?? "not ordered"} · ${c.itemCode ?? "ITEM NOT MATCHED"}`));
list("Given another number than the sheet's", p.renumbered);
list("Changed from the sheet (delivered, status, approval, needed by, item matched)", p.update.map((u) => `#${u.reqNo}: ${JSON.stringify(u.was)} becomes ${JSON.stringify(u.set)}`));
list("Opening orders (ordered before the cutover; vendor and PO no. to fill on the order tracker)", p.opening.map((x) => `#${x.reqNo}: ${x.qty} × ${x.itemCode} · ${x.plant}`));
list("Left as the app has them (ordered or closed in the app)", p.untouched);
list("Open rows whose item is not matched (cannot be ordered until matched)", p.unmatched);
list("To confirm with the plant", p.notes);
console.log(`\nVendors (DRUM INDENT, VENDOR'S DETAILS)${apply && has("vendors") ? ": put in" : ": dry run"}`);
list("  To add", vendors.add.map((v) => `${v.name} · code ${v.supplierCode ?? "–"} · ${v.phone ?? "no number"} · ${v.email ?? "no mail"}`));
list("  Blank details to fill on vendors the app holds", vendors.fill.map((f) => `${f.name}: ${JSON.stringify(f.set)}`));
list("  Look like a vendor the app holds: NOT put in, a person decides (type the details in Masters, or keep both)", vendors.alike.map((a) => `${a.sheet.name} (code ${a.sheet.supplierCode ?? "–"}, ${a.sheet.phone ?? "no number"}) looks like ${a.app.join(" / ")}`));
list("  Notes", vendors.notes);
console.log(`\n  Rate cells: ${vendors.rates.length}, none imported (they mix plant, quantity and rate, e.g. K-380-1775). Nilanjana reads each and types the rate in Masters, Vendor rates.${arg("out") ? "" : " Use --out=<file> for the list."}`);

const out = arg("out");
if (out) {
  writeFileSync(out, JSON.stringify({ day, applied: apply, sheet: { rows: rows.length, open: open.length }, requisitions: p, vendors }, null, 2));
  console.log(`\nFull lists written to ${out}`);
}
await db.$disconnect();

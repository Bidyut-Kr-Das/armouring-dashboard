// npm run env:sort [-- path/to/.env]: puts the settings of a .env in the order and sections of .env.example (default: .env here).
// Settings .env.example does not have go last, still live, and are listed. Values are never changed or printed: the old file is
// kept as <file>.backup-<time>, and nothing is written if a value would come out different.
import { copyFileSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual, parseEnv } from "node:util";

const file = process.argv[2] ?? ".env";
const example = readFileSync(join(import.meta.dirname, "..", ".env.example"), "utf8").split(/\r?\n/);
const old = readFileSync(file, "utf8").replace(/^\uFEFF/, "");
const eol = old.includes("\r\n") ? "\r\n" : "\n";

// Each setting with its lines exactly as written (a quoted value may run over several lines). Set twice: the last one counts, as when the app reads it.
const settings = new Map<string, string>();
const twice = new Set<string>();
const off: string[] = []; // settings someone commented out, with a value
const odd: string[] = []; // lines that are neither a setting nor a comment
let notes = 0;
const lines = old.split(/\r?\n/);
for (let i = 0; i < lines.length; i++) {
  const line = lines[i];
  const m = line.match(/^\s*(?:export\s+)?([\w.-]+)\s*=\s*(.*)$/);
  if (!m) {
    if (!line.trim() || example.includes(line)) continue;
    if (/^\s*#\s*[A-Z][A-Z0-9_]+\s*=\s*[^\s#]/.test(line)) off.push(line);
    else if (!line.trim().startsWith("#")) odd.push(line);
    else if (!/^# (=|-){5,} /.test(line)) notes++;
    continue;
  }
  const quote = m[2].match(/^["'`]/)?.[0];
  let end = i;
  if (quote && !m[2].slice(1).includes(quote)) {
    const close = lines.findIndex((l, j) => j > i && l.includes(quote));
    if (close > 0) end = close;
  }
  if (settings.has(m[1])) twice.add(m[1]);
  settings.set(m[1], lines.slice(i, end + 1).join(eol));
  i = end;
}

const out: string[] = [];
const missing: string[] = [];
const left = new Map(settings);
let part = "", section = "";
for (const line of example) {
  if (/^# =+ /.test(line)) [part, section] = [line, ""];
  else if (/^# -+ /.test(line)) section = line;
  const name = line.match(/^(?:# )?([A-Z][A-Z0-9_]+)=/)?.[1];
  if (!name) continue;
  if (!left.has(name)) {
    if (!line.startsWith("#")) missing.push(name);
    continue;
  }
  if (part) out.push("", part);
  if (section) out.push("", section);
  part = section = "";
  out.push(left.get(name)!);
  left.delete(name);
}
const extra = [...left.keys()].sort();
if (extra.length) out.push("", "# ==================== NOT IN .env.example ====================", "", ...extra.map((n) => left.get(n)!));
if (off.length) out.push("", "# ==================== COMMENTED OUT BEFORE ====================", "", ...off);
if (odd.length) out.push("", "# ==================== NOT UNDERSTOOD ====================", "", ...odd);
const text = ["# Sorted by npm run env:sort. What each setting does: .env.example", ...out, ""].join(eol);

if (!isDeepStrictEqual({ ...parseEnv(text) }, { ...parseEnv(old) })) {
  console.error(`${file} was NOT changed: sorting it would change a value. Look for a quote that is not closed.`);
  process.exit(1);
}
const list = (title: string, names: Iterable<string>) => {
  const all = [...names];
  if (all.length) console.log(`\n${title} (${all.length}):\n${all.map((n) => `  ${n}`).join("\n")}`);
};
if (text === old) console.log(`${file} is sorted already.`);
else {
  const backup = `${file}.backup-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}`;
  copyFileSync(file, backup);
  writeFileSync(file, text);
  console.log(`${file} sorted: ${settings.size} settings. The old file, with its secrets, is ${backup}`);
  if (notes) console.log(`${notes} comment lines were left out; they are in that old file.`);
}
list("Not in .env.example, kept: this app does not read them; another program on this computer may", extra);
list("Set more than once, the last one kept", twice);
list("Required or required when live, but not set", missing);

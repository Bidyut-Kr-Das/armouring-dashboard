// The few date-fns calls the tender executive code used (format, parse), for the tokens it uses: d dd do M MM MMM MMMM
// yy yyyy h hh H HH mm ss SSS a XXX and 'quoted' literals. No date-fns dependency here (user rule: no new deps).
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const TOKEN = /'[^']*'|d{1,2}o?|M{1,4}|y{2,4}|h{1,2}|H{1,2}|m{1,2}|s{1,2}|S{3}|a|X{3}/g;
const pad = (n: number, w = 2) => String(n).padStart(w, "0");
const ordinal = (n: number) => n + ((n % 100 >= 11 && n % 100 <= 13) ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th"));

/** date-fns `format` for the tokens above, in local time. */
export function format(date: Date, fmt: string): string {
  return fmt.replace(TOKEN, (t) => {
    const h = date.getHours();
    switch (t) {
      case "d": return String(date.getDate());
      case "dd": return pad(date.getDate());
      case "do": return ordinal(date.getDate());
      case "M": return String(date.getMonth() + 1);
      case "MM": return pad(date.getMonth() + 1);
      case "MMM": return MONTHS[date.getMonth()].slice(0, 3);
      case "MMMM": return MONTHS[date.getMonth()];
      case "yy": return pad(date.getFullYear() % 100);
      case "yyyy": return pad(date.getFullYear(), 4);
      case "h": return String(h % 12 || 12);
      case "hh": return pad(h % 12 || 12);
      case "H": return String(h);
      case "HH": return pad(h);
      case "m": return String(date.getMinutes());
      case "mm": return pad(date.getMinutes());
      case "s": return String(date.getSeconds());
      case "ss": return pad(date.getSeconds());
      case "SSS": return pad(date.getMilliseconds(), 3);
      case "a": return h < 12 ? "AM" : "PM";
      default: return t.startsWith("'") ? t.slice(1, -1) : t;
    }
  });
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const SRC: Record<string, string> = {
  d: "(\\d{1,2})", dd: "(\\d{1,2})", M: "(\\d{1,2})", MM: "(\\d{1,2})", MMM: "([a-z]{3})", MMMM: "([a-z]+)",
  yy: "(\\d{1,2})", yyyy: "(\\d{1,4})", h: "(\\d{1,2})", hh: "(\\d{1,2})", H: "(\\d{1,2})", HH: "(\\d{1,2})",
  m: "(\\d{1,2})", mm: "(\\d{1,2})", s: "(\\d{1,2})", ss: "(\\d{1,2})", SSS: "(\\d{3})", a: "([ap])\\.?\\s?m\\.?", XXX: "(Z|[+-]\\d{2}:?\\d{2})",
};

/** date-fns `parse`: the whole string must match `fmt` (trailing spaces allowed) and be a real date, else Invalid Date. */
export function parse(str: string, fmt: string, reference: Date): Date {
  const keys: string[] = [];
  let src = "";
  let last = 0;
  for (const m of fmt.matchAll(TOKEN)) {
    src += esc(fmt.slice(last, m.index));
    last = m.index + m[0].length;
    if (m[0].startsWith("'")) { src += esc(m[0].slice(1, -1)); continue; }
    if (!SRC[m[0]]) return new Date(NaN);
    src += SRC[m[0]];
    keys.push(m[0]);
  }
  src += esc(fmt.slice(last));
  const hit = new RegExp(`^${src}\\s*$`, "i").exec(str);
  if (!hit) return new Date(NaN);
  let y = reference.getFullYear(), mo = 0, d = 1, H = 0, mi = 0, s = 0, ms = 0, pm: boolean | null = null, tz: number | null = null;
  let h12 = false;
  for (let i = 0; i < keys.length; i++) {
    const v = hit[i + 1];
    const n = Number(v);
    switch (keys[i]) {
      case "d": case "dd": d = n; break;
      case "M": case "MM": mo = n - 1; break;
      case "MMM": mo = MONTHS.findIndex((x) => x.slice(0, 3).toLowerCase() === v.toLowerCase()); break;
      case "MMMM": mo = MONTHS.findIndex((x) => x.toLowerCase() === v.toLowerCase()); break;
      case "yy": { const ref = reference.getFullYear(); y = 2000 + n > ref + 50 ? 1900 + n : 2000 + n; break; }
      case "yyyy": y = n; break;
      case "h": case "hh": H = n; h12 = true; if (n < 1 || n > 12) return new Date(NaN); break;
      case "H": case "HH": H = n; break;
      case "m": case "mm": mi = n; break;
      case "s": case "ss": s = n; break;
      case "SSS": ms = n; break;
      case "a": pm = v.toLowerCase() === "p"; break;
      case "XXX": tz = v.toUpperCase() === "Z" ? 0 : (v[0] === "-" ? -1 : 1) * (Number(v.slice(1, 3)) * 60 + Number(v.slice(-2))); break;
    }
  }
  if (h12 && pm !== null) H = (H % 12) + (pm ? 12 : 0);
  if (mo < 0 || mo > 11 || H > 23 || mi > 59 || s > 59) return new Date(NaN);
  const out = new Date(0);
  if (tz !== null) {
    out.setUTCFullYear(y, mo, d);
    out.setUTCHours(H, mi, s, ms);
    if (out.getUTCDate() !== d || out.getUTCMonth() !== mo) return new Date(NaN);
    return new Date(out.getTime() - tz * 60_000);
  }
  out.setFullYear(y, mo, d);
  out.setHours(H, mi, s, ms);
  return out.getDate() === d && out.getMonth() === mo ? out : new Date(NaN);
}

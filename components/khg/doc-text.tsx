// A handover document as the MD wrote it (Markdown): headings, paragraphs, lists, bold, links. A Markdown table is shown
// as one line per row ("Column: value · …"), so the page has no data table outside the shared table. Server component.
import type { ReactNode } from "react";

/** **bold**, [text](url) and bare http(s) links in one line. */
function inline(s: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /\*\*([^*]+)\*\*|\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)|(https?:\/\/[^\s)]+)|`([^`]+)`/g;
  let last = 0;
  for (const m of s.matchAll(re)) {
    if (m.index > last) out.push(s.slice(last, m.index));
    const k = out.length;
    if (m[1]) out.push(<b key={k}>{m[1]}</b>);
    else if (m[2]) out.push(<a key={k} href={m[3]} target="_blank" rel="noreferrer" className="text-accent underline">{m[2]}</a>);
    else if (m[4]) out.push(<a key={k} href={m[4]} target="_blank" rel="noreferrer" className="break-all text-accent underline">{m[4]}</a>);
    else out.push(<code key={k} className="rounded bg-ground px-1">{m[5]}</code>);
    last = m.index + m[0].length;
  }
  if (last < s.length) out.push(s.slice(last));
  return out;
}

const cells = (l: string) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());

export function DocText({ text, skipTitle = true }: { text: string; skipTitle?: boolean }) {
  const lines = text.replace(/^---\n[\s\S]*?\n---\n/, "").split("\n");
  const blocks: ReactNode[] = [];
  let i = 0;
  while (i < lines.length) {
    const l = lines[i];
    const k = blocks.length;
    if (!l.trim() || /^-{3,}$/.test(l.trim())) {
      i++;
      continue;
    }
    const h = /^(#{1,4})\s+(.*)$/.exec(l);
    if (h) {
      i++;
      if (h[1].length === 1 && skipTitle) continue;
      blocks.push(<h3 key={k} className={h[1].length <= 2 ? "mt-4 text-lg font-semibold" : "mt-3 text-md font-semibold"}>{inline(h[2])}</h3>);
      continue;
    }
    if (l.trim().startsWith("|")) {
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith("|")) rows.push(cells(lines[i++]));
      const [head, ...rest] = rows.filter((r) => !r.every((c) => /^:?-{2,}:?$/.test(c)));
      blocks.push(
        <ul key={k} className="my-1 space-y-1 pl-5 list-disc">
          {rest.map((r, j) => (
            <li key={j}>{r.map((c, n) => <span key={n}>{n > 0 && " · "}{head?.[n] && n > 0 ? <span className="text-ink-2">{head[n]}: </span> : null}{inline(c)}</span>)}</li>
          ))}
        </ul>,
      );
      continue;
    }
    if (/^\s*([-*]|\d+\.)\s+/.test(l)) {
      const ordered = /^\s*\d+\./.test(l);
      const items: string[] = [];
      while (i < lines.length && /^\s*([-*]|\d+\.)\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*([-*]|\d+\.)\s+/, ""));
      const List = ordered ? "ol" : "ul";
      blocks.push(<List key={k} className={`my-1 space-y-1 pl-5 ${ordered ? "list-decimal" : "list-disc"}`}>{items.map((t, j) => <li key={j}>{inline(t)}</li>)}</List>);
      continue;
    }
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() && !/^(#{1,4}\s|\s*([-*]|\d+\.)\s|\|)/.test(lines[i])) para.push(lines[i++].trim());
    blocks.push(<p key={k} className="my-1.5">{inline(para.join(" "))}</p>);
  }
  return <div className="max-w-[110ch] text-md leading-relaxed">{blocks}</div>;
}

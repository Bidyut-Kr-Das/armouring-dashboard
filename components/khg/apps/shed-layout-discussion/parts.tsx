import Image from "next/image";
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { linkOf, type Dated, type Drawing, type Inline, type Picture, type Card as CardData } from "@/lib/khg/apps/shed-layout-discussion";

/** A link of the source: a section of this page, a dashboard page (in place of a claude.ai app), or an outside page. */
export function A({ href, style, children }: { href: string; style?: CSSProperties; children: ReactNode }) {
  const to = linkOf(href);
  if (to.kind === "none") return <>{children}</>; // a claude.ai app with no dashboard page: its wording, no link
  if (to.kind === "page") return <Link href={to.href} style={style}>{children}</Link>;
  if (to.kind === "anchor") return <a href={to.href} style={style}>{children}</a>;
  return <a href={to.href} style={style} target="_blank" rel="noreferrer">{children}</a>;
}

/** Text with the source's bold runs, links and status tags. */
export function Rich({ parts }: { parts: readonly Inline[] }) {
  return (
    <>
      {parts.map((p, i) =>
        typeof p === "string" ? p
        : "b" in p ? <b key={i}>{p.b}</b>
        : "tag" in p ? <span key={i} className={`tag t-${p.tag}`}>{p.label}</span>
        : <A key={i} href={p.href}>{p.label}</A>,
      )}
    </>
  );
}

/** A drawing of the source, element by element (attributes as the source wrote them). */
export function Svg({ d, className }: { d: Drawing; className?: string }) {
  return (
    <svg className={className} viewBox={d.viewBox} role="img" aria-label={d.label}>
      {d.shapes.map((s, i) => {
        const style = s.fontSize || s.fill ? { fontSize: s.fontSize, fill: s.fill } : undefined;
        switch (s.el) {
          case "rect": return <rect key={i} className={s.cls} {...s.a} />;
          case "line": return <line key={i} className={s.cls} {...s.a} />;
          case "circle": return <circle key={i} className={s.cls} {...s.a} />;
          case "path": return <path key={i} className={s.cls} {...s.a} />;
          case "text": return <text key={i} className={s.cls} {...s.a} textAnchor={s.anchor} style={style}>{s.text}</text>;
        }
      })}
    </svg>
  );
}

/** A picture in its frame: the file as embedded in the source, shown at the same size (the frame scrolls sideways on a phone). */
export function Fig({ img }: { img: Picture }) {
  return (
    <div className="fig">
      <Image alt={img.alt} src={img.src} width={img.width} height={img.height} unoptimized />
    </div>
  );
}

export function Timeline({ items }: { items: readonly Dated[] }) {
  return (
    <ul className="tl">
      {items.map((x, i) => (
        <li key={i}>
          <time>{x.date}</time>
          <span><Rich parts={x.text} /></span>
        </li>
      ))}
    </ul>
  );
}

/** A card with a heading and its points; `ordered` for the numbered agenda list. */
export function Card({ c, ordered }: { c: CardData; ordered?: boolean }) {
  const points = c.points.map((p, i) => <li key={i}><Rich parts={p} /></li>);
  return (
    <div className="card">
      <h3>{c.title}</h3>
      {ordered ? <ol>{points}</ol> : <ul>{points}</ul>}
    </div>
  );
}

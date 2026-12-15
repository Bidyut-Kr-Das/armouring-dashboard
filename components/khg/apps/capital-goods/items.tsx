"use client";
import { ArrowLeft } from "lucide-react";

import { CSN, DN, GROUPS, ITEMS, OFFER, ZN, dband, kmOf, rowsOfItem, searchItems, type CStat, type CapData, type DBand, type Item, type Zone } from "@/lib/khg/apps/capital-goods";
import { ContactTile, FoundTile, RegionTile, SiteLine, cssVar } from "./parts";

type Props = {
  data: CapData;
  /** Index in ITEMS of the open list, -1 for the tiles. */
  isel: number;
  setIsel: (i: number) => void;
  /** The group tile picked inside a list ("" none, "all", a region, a contact status or a distance band). */
  zsel: string;
  setZsel: (z: string) => void;
  isq: string;
  setIsq: (q: string) => void;
};

const Pick = ({ on, n, label, onClick }: { on: boolean; n: number; label: string; onClick: () => void }) => (
  <button type="button" className={on ? "tile on" : "tile"} onClick={onClick}>
    <span className="tn">{n}</span>
    <span className="tl">{label}</span>
  </button>
);

/**
 * Purchase / Service Items: every product and service vendor tab of the vendor sheet, in groups; a tile opens its list
 * by region (products) or by contact status and distance (service vendors). The AI "Find suitable vendors" search of
 * the source is hidden in this pass.
 */
export function Items({ data, isel, setIsel, zsel, setZsel, isq, setIsq }: Props) {
  const { tabs, vendors } = data;
  const top = () => window.scrollTo(0, 0);
  if (isel < 0) {
    const found = isq.length >= 2 ? searchItems(tabs, isq) : null;
    const tile = (it: Item, i: number) => {
      const r = rowsOfItem(tabs, it);
      const off = it.rfq ? vendors.filter((v) => v.rfq === it.rfq && OFFER.has(v.st)).length : 0;
      let ml = 0,
        rp = 0;
      if (r && !it.ref)
        for (const x of r)
          if (x.ms) {
            ml++;
            if (x.ms === 2) rp++;
          }
      return (
        <button
          key={i}
          type="button"
          className="tile it"
          style={cssVar("--tc", it.c || "var(--acc)")}
          onClick={() => {
            setIsel(i);
            setZsel("all");
            top();
          }}
        >
          {it.ic && <span className={/^[A-Z]+$/.test(it.ic) ? "ic tx" : "ic"}>{it.ic}</span>}
          <span className="tn">{r ? r.length : "…"}</span>
          <span className="tl">{it.n}</span>
          {!r ? null : !r.length ? (
            <span className="tm" style={{ color: "var(--warn)" }}>
              Empty – search pending
            </span>
          ) : it.ref ? (
            <span className="tm">reference list</span>
          ) : (
            <span className="tm" style={{ color: "var(--mut,#5b6470)" }}>
              {ml} mailed · {rp} replied
            </span>
          )}
          {it.rfq && <span className="tm">{off} offers</span>}
        </button>
      );
    };
    return (
      <>
        <div id="ihead">
          <h2 style={{ margin: "0 0 4px", fontSize: 22 }}>Purchase / Service Items</h2>
          <p className="sub" style={{ marginBottom: 8 }}>
            Every product and service vendor tab in the vendor sheet, in groups. Each tile: vendors in list · mailed · replied. A new vendor tab in the sheet shows up here by itself.
          </p>
          <input
            type="search"
            placeholder="Search by vendor name, city, product or phone"
            aria-label="Search by vendor name, city, product or phone"
            style={{ width: "100%", padding: "10px 12px", border: "1px solid #c9ced6", borderRadius: 10, font: "inherit", marginBottom: 8 }}
            value={isq}
            onChange={(e) => setIsq(e.target.value.trim())}
          />
        </div>
        <p className="state" />
        <div id="ilist">
          {found ? (
            <>
              <h3>
                Search “{isq}” · {found.length} found
              </h3>
              <div className="tiles">{found.length ? found.slice(0, 150).map(([lab, x], i) => <FoundTile key={i} lab={lab} x={x} />) : <p className="empty">No vendor matches.</p>}</div>
            </>
          ) : (
            GROUPS.map(([k, l]) => {
              const L = ITEMS.map((it, i) => [it, i] as const).filter(([it]) => (it.g || "new") === k);
              if (!L.length) return null;
              return (
                <div key={k} style={{ display: "contents" }}>
                  <h3 style={{ margin: "14px 0 6px" }}>
                    {l} · {L.length}
                  </h3>
                  <div className="tiles">{L.map(([it, i]) => tile(it, i))}</div>
                </div>
              );
            })
          )}
        </div>
      </>
    );
  }

  const it = ITEMS[isel],
    r = rowsOfItem(tabs, it) || [];
  const crumb = (
    <button
      className="btn g"
      type="button"
      style={{ margin: "0 8px 12px 0" }}
      onClick={() => {
        setIsel(-1);
        setZsel("");
        top();
      }}
    >
      <ArrowLeft aria-hidden size={14} style={{ verticalAlign: "-2px", marginRight: 4 }} />
      All items
    </button>
  );
  const toggle = (z: string) => () => setZsel(zsel === z ? "" : z);
  const head = (sub: string) => (
    <>
      {crumb}
      <h2 style={{ margin: "0 0 2px", fontSize: 22 }}>{it.n}</h2>
      <SiteLine k={it.n} />
      <p className="sub" style={{ margin: "0 0 12px" }}>
        {sub}
      </p>
    </>
  );

  if (it.cs) {
    const cs = Object.keys(CSN) as CStat[],
      bands = Object.keys(DN) as DBand[];
    const ord: Record<CStat, number> = { mail: 0, wa: 1, ph: 2, no: 3 };
    const L = r.filter((x) => !zsel || zsel === "all" || x.cs === zsel || (!!it.dist && dband(x) === zsel)).sort((a, b) => (it.dist ? kmOf(a) - kmOf(b) : ord[a.cs] - ord[b.cs]));
    const label = zsel && zsel !== "all" ? (CSN[zsel as CStat] ?? DN[zsel as DBand]) : "All";
    return (
      <div id="ilist">
        {head(`${r.length} in list · from tab ${it.t} · contact status`)}
        <div className="tiles">
          <Pick on={zsel === "all"} n={r.length} label="All" onClick={toggle("all")} />
          {cs.map((k) => (
            <Pick key={k} on={zsel === k} n={r.filter((x) => x.cs === k).length} label={CSN[k]} onClick={toggle(k)} />
          ))}
        </div>
        {it.dist && (
          <>
            <h3 style={{ margin: "10px 0 6px" }}>Distance from Kharagpur (transport cost)</h3>
            <div className="tiles">
              {bands.map((k) => (
                <Pick key={k} on={zsel === k} n={r.filter((x) => dband(x) === k).length} label={DN[k]} onClick={toggle(k)} />
              ))}
            </div>
          </>
        )}
        <h3>
          {label} · {L.length}
          {it.dist ? " · nearest first" : ""}
        </h3>
        <div className="tiles">
          {L.map((x, i) => (
            <ContactTile key={i} x={x} dist={!!it.dist} />
          ))}
        </div>
      </div>
    );
  }

  const zones = Object.keys(ZN) as Zone[];
  const ord: Record<Zone, number> = { wb: 0, in: 1, out: 2, unk: 3 };
  const L = zsel ? r.filter((x) => zsel === "all" || x.z === zsel).sort((a, b) => ord[a.z] - ord[b.z]) : [];
  return (
    <div id="ilist">
      {head(`${r.length} vendors · from tab ${it.t}`)}
      <div className="tiles">
        <Pick on={zsel === "all"} n={r.length} label="All vendors" onClick={toggle("all")} />
        {zones.map((z) => (
          <Pick key={z} on={zsel === z} n={r.filter((x) => x.z === z).length} label={ZN[z]} onClick={toggle(z)} />
        ))}
      </div>
      {zsel ? (
        <>
          <h3>
            {zsel === "all" ? "All vendors" : ZN[zsel as Zone]} · {L.length}
          </h3>
          <div className="tiles">{L.length ? L.map((x, i) => <RegionTile key={i} x={x} />) : <p className="empty">No vendor in this group.</p>}</div>
        </>
      ) : (
        <p className="sub">Tap a group to see its vendors.</p>
      )}
    </div>
  );
}

"use client";

import { Badge } from "@/components/ui/badge";
import type { Tone } from "@/lib/tables/shared";
import { createContext, useContext, useState, type CSSProperties, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { CSN, GMAIL, OFF_TITLE, SITES, ZS, repParts, type CStat, type ItemRow, type Zone } from "@/lib/khg/apps/capital-goods";
import { offTitle, useKhgPerms } from "../perms";
import { saveSite } from "./actions-vendor";

/** A CSS custom property on an element (the tiles take their colour from --tc / --ic). */
export const cssVar = (name: "--tc" | "--ic", value: string, more?: CSSProperties) => ({ [name]: value, ...more }) as CSSProperties;

/** Requirement → plant / site, and which requirement's editor is open (one at a time, as in the app). */
type Sites = { sites: Record<string, string>; editing: string; setEditing: (k: string) => void };
const SiteCtx = createContext<Sites>({ sites: {}, editing: "", setEditing: () => {} });
export function SiteProvider({ sites, children }: { sites: Record<string, string>; children: ReactNode }) {
  const [editing, setEditing] = useState("");
  return <SiteCtx.Provider value={{ sites, editing, setEditing }}>{children}</SiteCtx.Provider>;
}

/** "Plant / site" of a requirement, with its editor. Save writes App – Requirement Site (one row per requirement). */
export function SiteLine({ k }: { k: string }) {
  const { sites, editing, setEditing } = useContext(SiteCtx);
  const v = sites[k] || "";
  const off = offTitle(useKhgPerms());
  const router = useRouter();
  const [sel, setSel] = useState<string | null>(null);
  const [tx, setTx] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const close = () => {
    setSel(null);
    setTx(null);
    setErr("");
    setEditing("");
  };
  if (editing === k) {
    const other = v && !SITES.includes(v);
    return (
      <div className="pdef site" style={{ margin: "4px 0 8px", display: "grid", gap: 6 }}>
        <b>Which plant / site is this requirement for?</b>
        <select value={sel ?? (other ? "Other" : v)} onChange={(e) => setSel(e.target.value)} aria-label="Plant / site">
          {["", ...SITES, "Other"].map((o) => (
            <option key={o} value={o}>
              {o || "– choose –"}
            </option>
          ))}
        </select>
        <input placeholder="Other site / more detail (optional)" value={tx ?? (other ? v : "")} onChange={(e) => setTx(e.target.value)} aria-label="Other site / more detail" />
        <span>
          <button
            className="btn"
            type="button"
            disabled={!!off || busy}
            title={off}
            onClick={async () => {
              setBusy(true);
              setErr("");
              const r = await saveSite({ actionId: crypto.randomUUID(), name: k, sel: sel ?? (other ? "Other" : v), text: tx ?? (other ? v : ""), shown: v }).catch(() => null);
              setBusy(false);
              if (!r || !r.ok) return setErr(r?.reason === "stale" || r?.message.startsWith("Changed by someone else") ? r.message : `Could not save the plant / site – try again${r ? ` (${r.message})` : ""}`);
              router.refresh();
              close();
            }}
          >
            {busy ? "Saving…" : "Save"}
          </button>{" "}
          <button className="btn g" type="button" onClick={close}>
            Cancel
          </button>
        </span>
        {err && <span className="state err">{err}</span>}
      </div>
    );
  }
  return (
    <p className="m site" style={{ margin: "2px 0 8px" }}>
      Plant / site: <b>{v || <span style={{ color: "var(--warn)" }}>not set</span>}</b>{" "}
      <button type="button" className="btn g" style={{ padding: "2px 10px", fontSize: 13, minHeight: 0 }} onClick={() => setEditing(k)}>
        {v ? "Change" : "Add"}
      </button>
    </p>
  );
}

const ZONE_TONE: Record<Zone, Tone> = { wb: "good", in: "accent", out: "apricot", unk: "neutral" };
const CONTACT_TONE: Record<CStat, Tone> = { mail: "good", wa: "mint", ph: "warning", no: "neutral" };
/** The tone of a status class of lib/khg/apps/capital-goods.ts (cls, qst). */
const STATUS_TONE: Record<string, Tone> = { po: "good", offer: "accent", due: "critical", fail: "critical", qr: "good", qa: "butter", qn: "critical", qx: "neutral" };
export const RegionBadge = ({ z }: { z: Zone }) => <Badge tone={ZONE_TONE[z]}>{ZS[z]}</Badge>;
export const ContactBadge = ({ k }: { k: CStat }) => <Badge tone={CONTACT_TONE[k]}>{CSN[k]}</Badge>;
export const StatusBadge = ({ c, children }: { c: string; children: ReactNode }) => <Badge tone={STATUS_TONE[c] ?? "neutral"} wrap>{children}</Badge>;

/** A representative text with its phone numbers as tel: links; "Contact not found yet" when there is none. */
export function Rep({ t }: { t: string }) {
  if (!t) return <span style={{ color: "var(--mute)" }}>Contact not found yet</span>;
  return (
    <>
      {repParts(t).map((p, i) =>
        typeof p === "string" ? (
          p
        ) : (
          <a key={i} href={`tel:${p.tel}`} style={{ color: "var(--acc)", fontWeight: 600 }}>
            {p.text}
          </a>
        ),
      )}
    </>
  );
}

/** "Open mail" of a Gmail thread, in the purchase3 mailbox. */
export const MailLink = ({ k, children, className }: { k: string; children: ReactNode; className?: string }) => (
  <a className={className} href={GMAIL + k} target="_blank" rel="noopener">
    {children}
  </a>
);

/** A link of the source that wrote the sheet on tap (drop / undo drop a query): shown, switched off. */
export const OffLink = ({ children, color }: { children: ReactNode; color?: string }) => (
  <a href="#" aria-disabled="true" title={OFF_TITLE} style={{ color, cursor: "not-allowed" }} onClick={(e) => e.preventDefault()}>
    {children}
  </a>
);

const mailState = (x: ItemRow) => (x.ms ? (x.ms === 2 ? "Replied" : "Mailed – awaiting reply") : "Not mailed yet");
const shown = (ph: string) => ph && !/^not found/i.test(ph);

/** A vendor tile of a search result: which list it is from, where, what, phone, email, mail status. */
export function FoundTile({ lab, x }: { lab: string; x: ItemRow }) {
  return (
    <div className="tile vt">
      <span className="vm" style={{ fontWeight: 700, color: "var(--acc)" }}>
        {lab}
      </span>
      <span className="vn">{x.n}</span>
      {(x.c || x.addr) && <span className="vm">{x.c || x.addr}</span>}
      {x.m && <span className="vm">{x.m.slice(0, 90)}</span>}
      {shown(x.ph) && <span className="vm">{x.ph}</span>}
      {x.em.includes("@") && <span className="vm">{x.em}</span>}
      <span className="vm">{mailState(x)}</span>
    </div>
  );
}

/** A vendor tile of a service-vendor list (contact status, distance). */
export function ContactTile({ x, dist }: { x: ItemRow; dist: boolean }) {
  return (
    <div className="tile vt">
      <ContactBadge k={x.cs} />
      <span className="vn">{x.n}</span>
      {x.c && <span className="vm">{x.c}</span>}
      {dist && x.km && <span className="vm">{x.km}</span>}
      {shown(x.ph) && <span className="vm">{x.ph}</span>}
      {x.em.includes("@") && <span className="vm">{x.em}</span>}
      {x.m && <span className="vm">{x.m.slice(0, 90)}</span>}
    </div>
  );
}

/** A vendor tile of a product list (region, contact person, website, where it was found). */
export function RegionTile({ x }: { x: ItemRow }) {
  return (
    <div className="tile vt">
      <RegionBadge z={x.z} />
      <span className="vn">{x.n}</span>
      {(x.c || x.addr) && <span className="vm">{x.c || x.addr}</span>}
      {x.m && <span className="vm">{x.m.slice(0, 90)}</span>}
      {x.cp && !/not found/i.test(x.cp) && <span className="vm">{x.cp}</span>}
      {shown(x.ph) && <span className="vm">{x.ph}</span>}
      {/^https:\/\//.test(x.w) && (
        <a className="vm" href={x.w} target="_blank" rel="noopener">
          website
        </a>
      )}
      {x.src &&
        (/^https?:\/\//.test(x.src) ? (
          <a className="vm" href={x.src} target="_blank" rel="noopener">
            Found on: {x.src.replace(/^https?:\/\/(www\.|m\.)?/, "").split("/")[0]}
          </a>
        ) : (
          <span className="vm">Found on: {x.src.slice(0, 60)}</span>
        ))}
    </div>
  );
}

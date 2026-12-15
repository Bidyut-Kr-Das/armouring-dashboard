"use client";

import { useState, type ReactNode } from "react";
import { CALL_LIST_HREF, SHEET_URL, callsDue, decOf, isAppr, isStopped, type CapData, type PType, type Vendor } from "@/lib/khg/apps/capital-goods";
import { CallListBox, Home } from "./home";
import { Items } from "./items";
import { SiteProvider, cssVar } from "./parts";
import { Pending } from "./pending";
import { Base, Compare, Gpt } from "./screens";
import { VendorDialog, Vendors, type VendorFilter } from "./vendors";

type View = "home" | "vendors" | "compare" | "items" | "base" | "pending" | "gpt";
const NAV: [View, string][] = [
  ["home", "Home"],
  ["vendors", "Vendors"],
  ["items", "Purchase / Service Items"],
  ["base", "Vendors all"],
  ["pending", "Pending"],
];

/**
 * The Capital goods purchase app: header, the screens (Home, Vendors, Purchase / Service Items, Vendors all, Pending,
 * Compare offers, ChatGPT commands), the vendor sheet and the bottom nav. All state is the view; nothing is written.
 */
export function CapitalApp({ data, compareTable }: { data: CapData; compareTable: ReactNode }) {
  const [view, setView] = useState<View>("home");
  const [hfil, setHfil] = useState("");
  const [vf, setVf] = useState<VendorFilter>({ q: "", fr: "", fs: "" });
  const [cur, setCur] = useState<Vendor | null>(null);
  const [crfq, setCrfq] = useState("Geared Motor 25 HP");
  const [isel, setIsel] = useState(-1);
  const [zsel, setZsel] = useState("");
  const [isq, setIsq] = useState("");
  const [ptype, setPtype] = useState<PType | "">("");
  const [popen, setPopen] = useState<ReadonlySet<number>>(new Set());
  const [focus, setFocus] = useState(-1);
  const [clOpen, setClOpen] = useState(false);

  const show = (v: View) => {
    setView(v);
    if (v === "items") {
      setIsel(-1);
      setZsel("");
    }
    if (v !== "pending") setFocus(-1);
    window.scrollTo(0, 0);
  };
  const back = (
    <button className="btn g back" type="button" onClick={() => show("home")}>
      ← Home
    </button>
  );

  const { pending, cl } = data;
  const crane = pending.findIndex((r) => isAppr(r) && /crane/i.test(r.item));
  const loaded = !data.error;
  const craneText = !loaded ? "Tap to approve / redraft / hold" : crane >= 0 ? decOf(pending[crane]) || "Waiting for your decision – tap to open" : "Tap to open";
  const due = cl ? callsDue(cl.info) : "";
  const openCrane = () => {
    setPtype("");
    show("pending");
    if (crane >= 0) {
      setPopen((s) => new Set(s).add(crane));
      setFocus(crane);
    }
  };

  return (
    <SiteProvider sites={data.sites}>
      <header>
        <h1>
          <button type="button" style={{ all: "unset", cursor: "pointer" }} onClick={() => show("home")}>
            Capital goods purchase
          </button>
        </h1>
        <p className="sub">Kharagpur capacity expansion · RFQs from purchase3 · saved to the Capital Goods Vendor Master sheet</p>
        <p style={{ margin: "6px 0 0" }}>
          <a className="btn" style={{ display: "inline-block", textDecoration: "none" }} href={SHEET_URL} target="_blank" rel="noopener">
            📊 Open vendor sheet
          </a>
        </p>
      </header>
      <div className="kmain">
        <p className={loaded ? "state" : "state err"}>{loaded ? `Live from the sheet · refreshed ${data.at}` : data.error}</p>

        {view === "home" && (
          <section>
            <div className="tiles">
              <button type="button" className="tile it" style={cssVar("--tc", "#10a37f")} onClick={() => show("gpt")}>
                <span className="ic">🤖</span>
                <span className="tl">ChatGPT commands</span>
                <span className="tm">Copy and paste in ChatGPT</span>
              </button>
              <button type="button" className="tile it" style={cssVar("--tc", "#c2410c")} onClick={openCrane}>
                <span className="ic">🏗️</span>
                <span className="tl">Crane RFQ</span>
                <span className="tm">{craneText}</span>
              </button>
              <a className="tile it" style={cssVar("--tc", "#0369a1", { textDecoration: "none" })} href={CALL_LIST_HREF}>
                <span className="ic">📞</span>
                <span className="tl">Call list (purchase team)</span>
                <span className="tm">{due ? `${due} calls due · opens the app` : "Opens the call-list app"}</span>
              </a>
              <button type="button" className="tile it" style={cssVar("--tc", "#b45309")} aria-expanded={clOpen} onClick={() => setClOpen(!clOpen)}>
                <span className="ic">🔔</span>
                <span className="tl">Alerts and Stop switch</span>
                <span className="tm">{!loaded ? "Call list job" : cl ? `${isStopped(cl.sw) ? "⛔ STOPPED" : "✅ Running"} · ${cl.al.length} alerts` : "Could not read the call sheet"}</span>
              </button>
            </div>
            {clOpen &&
              (cl ? (
                <CallListBox cl={cl} />
              ) : (
                <div style={{ background: "#fff", border: "1px solid #e2e5ea", borderRadius: 12, padding: 14, margin: "10px 0" }}>
                  <p className="sub">Could not read the call sheet</p>
                </div>
              ))}
            <Home
              data={data}
              hfil={hfil}
              setHfil={setHfil}
              onVendors={(fr, fs) => {
                setVf({ q: "", fr, fs });
                show("vendors");
              }}
              onCompare={(k) => {
                setCrfq(k);
                show("compare");
              }}
              onOpen={setCur}
              onItem={(i) => {
                show("items");
                setIsel(i);
                setZsel("all");
              }}
            />
          </section>
        )}

        {view === "vendors" && (
          <section>
            {back}
            <Vendors vendors={data.vendors} f={vf} setF={setVf} onOpen={setCur} />
          </section>
        )}

        {view === "base" && (
          <section>
            {back}
            <Base base={data.base} vendors={data.vendors} />
          </section>
        )}

        {/* Kept mounted: the shared table is rendered on the server and handed in once. */}
        <section hidden={view !== "compare"}>
          {back}
          <Compare vendors={data.vendors} crfq={crfq} setCrfq={setCrfq} table={compareTable} />
        </section>

        {view === "items" && (
          <section>
            {back}
            <Items data={data} isel={isel} setIsel={setIsel} zsel={zsel} setZsel={setZsel} isq={isq} setIsq={setIsq} />
          </section>
        )}

        {view === "gpt" && (
          <section>
            {back}
            <Gpt />
          </section>
        )}

        {view === "pending" && (
          <section>
            {back}
            <Pending
              pending={pending}
              checklist={data.checklist}
              vendors={data.vendors}
              ptype={ptype}
              setPtype={setPtype}
              open={popen}
              toggle={(i) =>
                setPopen((s) => {
                  const n = new Set(s);
                  if (!n.delete(i)) n.add(i);
                  return n;
                })
              }
              focus={focus}
            />
          </section>
        )}
      </div>

      <nav>
        {NAV.map(([v, label]) => (
          <button key={v} type="button" aria-current={v === view || (v === "home" && view === "compare")} onClick={() => show(v)}>
            {label}
          </button>
        ))}
      </nav>

      <VendorDialog
        v={cur}
        onClose={() => setCur(null)}
        onHome={() => {
          setCur(null);
          show("home");
        }}
      />
    </SiteProvider>
  );
}

"use client";
import { ArrowLeft, Bell, Compass, ExternalLink, Construction, MessageSquareText, Phone } from "lucide-react";

import { useState, type ReactNode } from "react";
import { waitingOf } from "@/lib/khg/apps/purchase-manager";
import { CALL_LIST_HREF, SHEET_URL, callsDue, decOf, isAppr, isStopped, type CapData, type PType, type Vendor } from "@/lib/khg/apps/capital-goods";
import { CallListBox, Home } from "./home";
import { Items } from "./items";
import { Manager } from "./manager";
import { SiteProvider, cssVar } from "./parts";
import { Pending } from "./pending";
import { Base, Compare, Gpt } from "./screens";
import { VendorDialog, Vendors, type VendorFilter } from "./vendors";

type View = "home" | "vendors" | "compare" | "items" | "base" | "pending" | "gpt" | "manager";
const NAV: [View, string][] = [
  ["home", "Home"],
  ["vendors", "Vendors"],
  ["items", "Purchase / Service Items"],
  ["base", "Vendors all"],
  ["pending", "Pending"],
  ["manager", "Purchase manager"],
];

/**
 * The Capital goods purchase app: the screens (Home, Vendors, Purchase / Service Items, Vendors all, Pending,
 * Compare offers, ChatGPT commands, Purchase manager), the vendor sheet and the bottom nav. All state is the view; the
 * controls that write call the server actions of actions-*.ts.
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
      <ArrowLeft aria-hidden size={14} style={{ verticalAlign: "-2px", marginRight: 4 }} />
      Home
    </button>
  );

  const { pending, cl } = data;
  const crane = pending.findIndex((r) => isAppr(r) && /crane/i.test(r.item));
  const loaded = !data.error;
  const craneText = !loaded ? "Tap to approve / redraft / hold" : crane >= 0 ? decOf(pending[crane]) || "Waiting for your decision – tap to open" : "Tap to open";
  const due = cl ? callsDue(cl.info) : "";
  const waitN = waitingOf(data.mgr.runs).length;
  const mgrLine = !loaded ? "Daily manager" : waitN ? `${waitN} waiting for your Yes` : data.mgr.runs.length ? "Nothing waiting for you" : "No runs yet";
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
      <div className="kmain">
        <p className={loaded ? "state" : "state err"}>{loaded ? `Live from the sheet · refreshed ${data.at}` : data.error}</p>

        {view === "home" && (
          <section>
            <div className="tiles">
              <button type="button" className="tile it" style={cssVar("--tc", "#10a37f")} onClick={() => show("gpt")}>
                <span className="ic"><MessageSquareText aria-hidden size={18} /></span>
                <span className="tl">Search prompts</span>
                <span className="tm">Run on the server, or copy into any AI</span>
              </button>
              <button type="button" className="tile it" style={cssVar("--tc", "#ff4f00")} onClick={() => show("manager")}>
                <span className="ic"><Compass aria-hidden size={18} /></span>
                <span className="tl">Purchase manager</span>
                <span className="tm">{mgrLine}</span>
              </button>
              <button type="button" className="tile it" style={cssVar("--tc", "#c2410c")} onClick={openCrane}>
                <span className="ic"><Construction aria-hidden size={18} /></span>
                <span className="tl">Crane RFQ</span>
                <span className="tm">{craneText}</span>
              </button>
              <a className="tile it" style={cssVar("--tc", "#0369a1", { textDecoration: "none" })} href={CALL_LIST_HREF}>
                <span className="ic"><Phone aria-hidden size={18} /></span>
                <span className="tl">Call list (purchase team)</span>
                <span className="tm">{due ? `${due} calls due · opens the app` : "Opens the call-list app"}</span>
              </a>
              <button type="button" className="tile it" style={cssVar("--tc", "#b45309")} aria-expanded={clOpen} onClick={() => setClOpen(!clOpen)}>
                <span className="ic"><Bell aria-hidden size={18} /></span>
                <span className="tl">Alerts and Stop switch</span>
                <span className="tm">{!loaded ? "Call list job" : cl ? `${isStopped(cl.sw) ? "STOPPED" : "Running"} · ${cl.al.length} alerts` : "Could not read the call sheet"}</span>
              </button>
            </div>
            {clOpen &&
              (cl ? (
                <CallListBox cl={cl} />
              ) : (
                <div style={{ background: "var(--card)", border: "1px solid var(--line-strong)", borderRadius: 8, padding: 14, margin: "10px 0" }}>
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
            <Gpt runs={data.mgr.runs} />
          </section>
        )}

        {view === "manager" && (
          <section>
            {back}
            <Manager mgr={data.mgr} />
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
        <a className="btn g sheet" href={SHEET_URL} target="_blank" rel="noopener">
          Open vendor sheet
          <ExternalLink aria-hidden size={14} />
        </a>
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

"use client";

// Capital goods purchase – the Home additions of the 17-Dec-26 app version: the manager's expected price on a card, the
// item-wise China split, Close card / Reopen (App – Closed Cards: the manager, reminders and call list skip a closed card)
// and one card per new requirement (App – New Requirements).
import { useRouter } from "next/navigation";
import { useState } from "react";
import { FilePlus2, Lock } from "lucide-react";
import { isClosedStatus, nrKey, type MgrData, type NewReq, type Split } from "@/lib/khg/apps/purchase-manager";
import type { WriteResult } from "@/lib/khg/write";
import { offTitle, useKhgPerms } from "../perms";
import { setCardStatus } from "./actions-manager";
import { cssVar } from "./parts";

const statusOf = (mgr: MgrData, k: string) => mgr.closed[k]?.s ?? "";
export const isClosedCard = (mgr: MgrData, k: string) => isClosedStatus(statusOf(mgr, k));

/** "Close card" with its confirm (MD only); "Reopen" for a closed one. */
export function CloseCard({ mgr, k, reopen }: { mgr: MgrData; k: string; reopen?: boolean }) {
  const perms = useKhgPerms();
  const router = useRouter();
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const go = async (close: boolean) => {
    setBusy(true);
    setErr("");
    let res: WriteResult;
    try {
      res = await setCardStatus({ actionId: crypto.randomUUID(), card: k, close, shown: statusOf(mgr, k) });
    } catch {
      res = { ok: false, reason: "failed", message: "Could not save – please try again." };
    }
    setBusy(false);
    if (!res.ok) return setErr(res.message);
    setAsk(false);
    router.refresh();
  };
  const md = !perms.md || busy;
  if (reopen)
    return (
      <button className="btn g" type="button" disabled={md} title={offTitle(perms, true)} onClick={() => go(false)}>
        Reopen
      </button>
    );
  return ask ? (
    <span className="pdef" style={{ display: "inline-block", padding: "6px 10px" }}>
      Close this card? The manager, reminders and call list will skip it. You can reopen it later.{" "}
      <button className="btn" type="button" disabled={md} onClick={() => go(true)}>
        Yes, close
      </button>{" "}
      <button className="btn g" type="button" onClick={() => setAsk(false)}>
        Cancel
      </button>
      {err && <span className="m" style={{ color: "var(--bad)", display: "block" }}>{err}</span>}
    </span>
  ) : (
    <button className="btn g" type="button" disabled={!perms.md} title={offTitle(perms, true)} onClick={() => setAsk(true)}>
      <Lock aria-hidden size={14} style={{ verticalAlign: "-2px", marginRight: 4 }} />
      Close card
    </button>
  );
}

/** The manager's expected price for a card. */
export function ExpectedPrice({ mgr, k }: { mgr: MgrData; k: string }) {
  const e = mgr.exp[k];
  if (!e) return null;
  return (
    <details className="pdef" style={{ margin: "6px 0" }}>
      <summary>
        <b>Expected price:</b> {e.price}
      </summary>
      <p className="m" style={{ margin: "6px 0 0" }}>
        {e.basis}
        {e.upd ? ` · updated ${e.upd}` : ""}
      </p>
    </details>
  );
}

/** Item-wise split of the China makers (tab Cable Machinery + Mail Log). */
export function ChinaSplit({ s }: { s: Split | null }) {
  if (!s) return null;
  const row = (l: string, a: number[]) => (
    <tr key={l} style={{ borderTop: "1px solid var(--line)" }}>
      <td style={{ padding: "4px 8px 4px 0" }}>{l}</td>
      {a.map((n, i) => (
        <td key={i} style={{ padding: "4px 6px", textAlign: "center", fontWeight: 700 }}>
          {n}
        </td>
      ))}
    </tr>
  );
  return (
    <div className="pdef" style={{ margin: "6px 0 8px", padding: "8px 10px", overflowX: "auto" }}>
      <b>Item-wise – China makers</b>
      <table style={{ borderCollapse: "collapse", fontSize: 14, marginTop: 4, width: "100%" }}>
        <thead>
          <tr style={{ color: "var(--mute)", fontSize: 12 }}>
            {["Item", "Known", "With email", "Mailed", "Replied"].map((h) => (
              <th key={h} style={{ fontWeight: 600, textAlign: h === "Item" ? "left" : "center" }}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {row("Caterpillar", s.cat)}
          {row("Portal pay-off / take-up", s.por)}
          {row("Spooler DIN 500", s.spo)}
        </tbody>
      </table>
      <p className="m" style={{ margin: "4px 0 0", fontSize: 12 }}>
        Total {s.total} China makers · {s.mailed} mailed · {s.replied} replied. One maker can cover several items.
      </p>
    </div>
  );
}

function NrCard({ mgr, r }: { mgr: MgrData; r: NewReq }) {
  const [open, setOpen] = useState(false);
  const n = r.tab ? mgr.nrCounts[r.tab] : undefined;
  const count = r.tab ? (n == null ? `Could not read tab ${r.tab}` : n ? `${n} vendor${n > 1 ? "s" : ""} in list · tab ${r.tab}` : `Empty – search pending · tab ${r.tab}`) : "";
  return (
    <div className="rfq" style={cssVar("--tc", "#7c3aed")}>
      <h2 style={{ cursor: "pointer" }} onClick={() => setOpen(!open)}>
        <span className="ric">
          <FilePlus2 aria-hidden size={18} />
        </span>
        {r.item}
      </h2>
      <p className="m" style={{ margin: "4px 0" }}>
        New requirement · {r.status || "New"}
      </p>
      {count && <p className="m" style={{ margin: "4px 0" }}>{count}</p>}
      {open ? (
        <>
          <p className="m">Saved {r.at}</p>
          {r.spec && <p>{r.spec}</p>}
          <p className="m">
            Qty: <b>{r.qty || "–"}</b> · Site: <b>{r.site || "not set"}</b>
            {r.by && (
              <>
                {" "}
                · needed by <b>{r.by}</b>
              </>
            )}
          </p>
          {r.note ? <div className="pdef" style={{ margin: "6px 0" }}>{r.note}</div> : <p className="m">The manager checks the vendor list at the next run (9:30 AM / 3 PM) and puts an enquiry draft or a vendor-search prompt on the Purchase manager page.</p>}
          <div className="row" style={{ marginTop: 10, gap: 8 }}>
            <button className="btn g" type="button" onClick={() => setOpen(false)}>
              Fold
            </button>
            <CloseCard mgr={mgr} k={nrKey(r.item)} />
          </div>
        </>
      ) : (
        <button className="btn g" type="button" onClick={() => setOpen(true)}>
          Open
        </button>
      )}
    </div>
  );
}

/** New requirement cards (open ones), then the closed cards with Reopen. */
export function NrCards({ mgr }: { mgr: MgrData }) {
  const open = mgr.nr.filter((r) => !isClosedCard(mgr, nrKey(r.item)));
  const closed = Object.entries(mgr.closed).filter(([, v]) => isClosedStatus(v.s));
  return (
    <>
      {open.map((r) => (
        <NrCard key={r.item} mgr={mgr} r={r} />
      ))}
      {closed.length > 0 && (
        <details className="pdef" style={{ gridColumn: "1/-1", marginTop: 8 }}>
          <summary>
            <b>Closed cards ({closed.length})</b> – the manager, reminders and call list skip these
          </summary>
          {closed.map(([k, v]) => (
            <div key={k} className="row" style={{ margin: "6px 0", gap: 10, alignItems: "center" }}>
              <b>{k.replace(/^NR: /, "")}</b> <span className="m">closed {v.at}</span> <CloseCard mgr={mgr} k={k} reopen />
            </div>
          ))}
        </details>
      )}
    </>
  );
}

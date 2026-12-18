import { Panel } from "@/components/ui/panel";

// Prepare > Bid pack (the source's components/v3/prepare/bid-pack.tsx): the preparation of one bid, head by head. The source
// shows the layout only (its figures, the AI price check and "Approve price" are not built), so this is its text.
const HEADS: { title: string; note?: string; items: string[]; after?: string }[] = [
  { title: "1. Common documents", note: "Picked from Master data, latest valid copy, named as the portal needs.",
    items: ["Incorporation, PAN, GST, MSME / Udyam", "ISO certificates, BIS licence", "Power of attorney, authorised signatory", "Audited financials, IT returns", "Covering letter, declarations, undertakings on company letterhead"],
    after: "Alert if any copy expires before the bid validity." },
  { title: "2. QR assessment", note: "AI reads each qualifying clause and matches it with proof from Master data, marking it met, noted or a gap.",
    items: ["Turnover, last 3 years: audited financials", "Net worth positive: balance sheet", "Past supply of similar cable: POs and performance certificates", "BIS licence valid", "Manufacturing capacity",
      "Purchase preference: MSE / MII / Startup, for EMD exemption and price preference", "Type test within the years asked: type test report"],
    after: "Each clause shows the tender page it came from." },
  { title: "3. Technical requirements",
    items: ["Spec read clause by clause; BOQ mapped to ERP items", "GTP filled from the Laser GTP tool", "Deviation sheet (nil or listed)", "Drawings, QAP, inspection and test plan", "Type test reports and sample test certificates"],
    after: "Technical team checks GTP and deviations before they go in." },
  { title: "4. Financial requirements",
    items: ["Costing draft built from the commercial terms (head 5): RM rates, drum, freight, interest", "Margin against the floor; AI price assessment (4a) from past tenders of the same utility",
      "Price schedule / BOQ in the tender's format, by type of bid, with price breakup where asked", "EMD / bid security and document fees: request to accounts with mode, bank and validity"] },
  { title: "4a. AI price assessment", note: "AI finds our last quotes for similar tenders of the same utility (same item type, kV, size), with the L1 and result of each, and adjusts them to today's RM rates from the circulars.",
    items: ["Suggested price band: between last L1 (today's RM) and our floor", "Today's costing draft: margin over cost", "AI view: how we fared on price in similar tenders of this utility, and where to quote. You decide the final price."],
    after: "Source: Results (L1, our rank), Enquiry to Quotation and costing history, RM circulars. Same check feeds the bid / no-bid score." },
  { title: "5. Commercial requirements", note: "AI lists each commercial term of the tender beside our standard term from Master data; anything that differs is flagged for a decision.",
    items: ["Price basis and GST", "Inspection", "Warranty", "Price variation clause", "Payment terms", "LD rate and cap", "Delivery period", "PBG % and validity", "Bid validity and contract period", "Mediation and arbitration"],
    after: "Accepted terms go into the commercial compliance sheet, deviations into the deviation sheet. The same terms carry into the contract, so costing, PV and billing all read one record." },
];

/** Tender terms that feed our costing and PV calculation directly: term, goes into, effect. */
const COSTING_FEED = [
  ["Firm or variable price", "Costing", "Firm: today's circular RM rates; variable: base-date rates"],
  ["PV clause, formula and base date", "PV calculation", "Set up on award in \"PV PROV open contracts\"; PV worked out on each bill from the circulars"],
  ["Payment terms (days)", "Costing", "Interest at 1% per 30 days of credit"],
  ["Delivery points and number of consignees", "Costing", "Freight per location from the freight-rate history"],
  ["Delivery period, LD, PBG", "Costing and contract", "Risk and bank charges added; LD and PBG dates tracked after award"],
];

const PEOPLE = ["Send a missing type test (owner)", "Check GTP and deviations (technical team)", "Check the costing draft", "Decide on differing commercial terms", "Approve the price", "Sign off and upload (authorised person)"];

const NOTE = "text-label text-ink-2";

export function BidPack() {
  return (
    <div className="space-y-6">
      <p className={NOTE}>The layout of a bid&apos;s preparation, as the Tender Executive Dashboard drew it. Nothing behind it reads a tender yet.</p>
      <div className="grid gap-6 md:grid-cols-2">
        {HEADS.map((h) => (
          <Panel key={h.title} title={h.title}>
            {h.note && <p className={NOTE}>{h.note}</p>}
            <ul className="my-2 list-disc space-y-1 pl-5 text-md">
              {h.items.map((i) => <li key={i}>{i}</li>)}
            </ul>
            {h.after && <p className={NOTE}>{h.after}</p>}
          </Panel>
        ))}
        <Panel title="Feeds our costing and PV calculation directly">
          <dl className="space-y-2 text-md">
            {COSTING_FEED.map(([term, into, effect]) => (
              <div key={term}>
                <dt className="font-semibold">{term}</dt>
                <dd className="text-ink-2">{into}: {effect}</dd>
              </div>
            ))}
          </dl>
        </Panel>
        <Panel title="6. Final check and submit">
          <p className="text-md text-ink-2">
            Every clause ticked against the pack; files sized and named for the portal; your sign-off; upload by the authorised person with login and DSC; bid
            receipt saved; opening and reverse auction dates on the calendar.
          </p>
        </Panel>
        <Panel title="Only these need a person">
          <ol className="list-decimal space-y-1 pl-5 text-md">
            {PEOPLE.map((p) => <li key={p}>{p}</li>)}
          </ol>
        </Panel>
        <Panel title="Rules built in">
          <p className="text-md">
            Nothing goes to the buyer without your sign-off; portal password and DSC stay with the authorised person; every figure taken from the tender shows its
            page number; documents come only from Master data.
          </p>
        </Panel>
      </div>
    </div>
  );
}

# Order to dispatch: the complete map (Puja, 18-Dec-26)

Every step below happens on mail. Each mail is tagged to the contract it belongs to, by the document no. it carries
(lib/sales/thread.ts, flow_mail_trail, mc_mails, order_mails).

**Three tracks run side by side, and stay so:** the ERP (documents and quantities), the mails (every conversation),
and the manual follow-up (calls, reminders, sheets like pre-planning). The app does not replace any of them; it tracks
all three against each contract line.

**Kharagpur and Dhulagori stay separate in the app** (each plant's pages as they are). Only the backend joins them:
a contract's production orders are looked up in both plants' plans, because it is one company.

**Spine of the ERP track:** the "SC / MC / IC REPORT" sheet (lib/sales/sc-mc-ic.ts): contract line (Contract + Item Code)
-> MC (Contract + Item Code + same party) -> two branches: production orders on the MC, and inspection offers (MC + Item Code)
-> inspection entry -> DI -> invoice (sale bill sheet) -> delivery (delivery sheet, freight auction).

**Standing rule for every mail the app sends or replies:** reply in the client's own thread and keep every address that
was in To / CC. Never drop one. Only exception: a competitor's address that was copied by mistake.

| # | Step | Mail | Where it is recorded | In the app today | Gap |
|---|------|------|----------------------|------------------|-----|
| 1 | Enquiry received | Client to us | Enquiry (docket ENQ-) | Enquiries, enquiry mail feed; client mail and phone kept | – |
| 2 | Quotation sent | Us to client | ERP quotation (LQ / LT) | Quotation on the item chain; price-move revisions | – |
| 3 | Client reply, target, re-offer, revised price | Both ways | Mails only | Only mails that carry the quotation no. are tagged | Thread of replies / target / revised price not followed as its own step |
| 4 | Contract / PO received | Client to us | Order copy mail, ERP contract (S4..Y-) | Order-copy mails, contract lines | – |
| 5 | Contract booked in ERP | Internal | ERP contract | Contract lines | Booking mail not tagged as its own step |
| 6 | MC (manufacturing clearance) from the party | Client to us | MC mail | MC page: Requested | – |
| 7 | MC entered in ERP, approvals | Internal | ERP MC (L1..Y-), approval mails | MC page: Approved, MC issued | – |
| 8 | Production order raised | Internal | ERP production order (P..Y-) | Kharagpur orders linked; Dhulagori / Poly Park plan not linked | Merge the Dhulagori production plan into the chain |
| 9 | Offer planned from the production timeline | – | Offer plan | Offers to raise (Club & Run ready dates) | Kharagpur only, as row 8 |
| 10 | Inspection call (offer) sent | Us to client | ERP offer (O1..Y-) | Inspection calls on the item | No follow-up once offered: overdue call (e.g. O126Y-659, due 30-Oct) is not flagged; no check that the offered qty is made |
| 11 | Inspection report received | Inspector / client to us | Mail, then ERP inspection entry | – | No step for "report received, ERP entry pending" |
| 12 | DI asked for, with the inspection report | Us to client | Mail | Inspection to DI page: DI not requested | – |
| 13 | DI received, entered in ERP | Client to us | ERP DI (D1..Y-) | DI requests: approved, DI entered | DI no. comes only from the delivery sheet, not the ERP copy |
| 14 | Factory ready, packing final | Factory to logistics | Pre-planning tab (Abhijit), truck requirement sheet | DIs not yet invoiced: NO REQUISITION / NO FO YET | Packing-final confirmation not a step of its own |
| 15 | Auction, vehicle final | Transporters | Freight auction (load, bids, allotment, FO) | Logistics desk | – |
| 16 | Vehicle placed | Transporter | Truck no., driver mobile | Auction trucks | – |
| 17 | Loaded, invoice made | Internal | Sale bill sheet (invoice, FO, LR, truck) = supply history | Invoices on the item, with DI, driver, delivery | – |
| 18 | Dispatch intimation to the party, with vehicle and driver contact | Us to client | Dispatch notice (PR #5) | Mail per PO and invoice day, off until switched on | Must go as a reply in the client's thread with all CCs; WhatsApp copy still to build |
| 19 | In transit, delivered | Transporter | Delivery sheet | Delivery status on the item | Client not told on delivery; signed DC / MRC follow-up not tracked |

## What to build, in this order

1. Dhulagori / Poly Park production into the chain (rows 8, 9), so every item has a stage and a ready date.
2. Inspection follow-up (rows 10, 11): overdue calls, offered qty not yet made, report received but not entered.
3. Packing-final step from the pre-planning tab (row 14).
4. Dispatch intimation as a reply in the client's thread with every CC kept (competitors removed), then WhatsApp (row 18).
5. Reply / target / revised-price thread after the quotation (row 3); delivery and DC / MRC follow-up (row 19).

import { describe, expect, it } from "vitest";
import { clientContact, threadDocs, threadMails } from "../../lib/sales/thread.ts";

const docs = threadDocs({
  quotationNo: "LQ26Y-00790", contractNo: "S426Y-00084", poNo: "7300002983(BRIJ).", mcNos: ["L126Y-00248", "L126Y-00248"], prodOrders: ["P726Y-00235"],
  offerNos: ["O126Y-659"], inspectionNos: [], diNos: ["D126Y-1245"], billNos: ["LP26Y-04087"],
});

describe("item thread", () => {
  it("lists every document no. once, in chain order, with the PO also by its number part", () => {
    expect(docs.map((d) => `${d.stage}:${d.no}`)).toEqual([
      "Quotation:LQ26Y-00790", "Contract:S426Y-00084", "Party PO:7300002983(BRIJ).", "Party PO:7300002983", "MC:L126Y-00248",
      "Production order:P726Y-00235", "Offer:O126Y-659", "DI:D126Y-1245", "Invoice:LP26Y-04087",
    ]);
  });
  it("tags mails to the latest stage they name", () => {
    const m = threadMails(docs, [
      { orderKey: "7300002983", mailDate: "2026-12-15", subject: "Dispatch Documents", sender: "puja.agarwal@laserpowerinfra.com", docType: "Invoice-GRN", link: "https://mail/x", driveLink: null, fileName: null },
      { orderKey: "UNRELATED", mailDate: "2026-12-15", subject: "no", sender: null, docType: null, link: "https://mail/y", driveLink: null, fileName: null },
    ], [
      { gmailId: "g1", receivedAt: new Date("2026-10-12T05:00:00Z"), subject: "MC request", sender: "x@laserpowerinfra.com", topic: "mc", kind: "request", threadId: "t", contractNos: ["S426Y-00084"], offerNos: [], inspectionNos: [], mcNos: ["L126Y-00248"], prodOrders: [] },
    ], (id) => `mail:${id}`);
    expect(m).toEqual([
      { stage: "Party PO", doc: "7300002983", date: "2026-12-15", subject: "Dispatch Documents", from: "puja.agarwal@laserpowerinfra.com", kind: "Invoice-GRN", url: "https://mail/x" },
      { stage: "MC", doc: "L126Y-00248", date: "2026-10-12", subject: "MC request", from: "x@laserpowerinfra.com", kind: "MC request", url: "mail:g1" },
    ]);
  });
  it("takes the client contact from the enquiry the quotation answered", () => {
    const e = [
      { docket_no: "ENQ-21002-25-26", quotation_no: "LQ26Y-00790", enquiry_from_email: "Naveen <naveen.kumar6@grinfra.com>", enquiry_contact_no: "+91- 9813-967-438", enquiry_contact_person: null },
      { docket_no: "ENQ-1", quotation_no: "LQ26Y-00999", enquiry_from_email: "other@x.com", enquiry_contact_no: null },
    ];
    expect(clientContact(e, "LQ26Y-00790")).toEqual({ email: "naveen.kumar6@grinfra.com", phone: "+91- 9813-967-438", from: "Enquiry ENQ-21002-25-26" });
    expect(clientContact(e, null).email).toBeNull();
  });
});

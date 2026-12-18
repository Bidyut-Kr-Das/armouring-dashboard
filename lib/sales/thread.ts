// One ordered item's whole thread (user, 18-Dec-26): quotation -> contract -> MC -> production order -> offer ->
// inspection -> DI -> invoice -> delivery, every document number of it, the client's contact, and every mail tagged to
// any of those numbers. Pure; the item page and the dispatch notice read it (lib/tables/defs-factory-b.ts, app/api/jobs/dispatch-notice).
//
// Where each link comes from:
//   quotation, contract, PO        sales_contract_lines (ERP open contract)
//   MC, production order           sales_mc_lines, sales_prod_orders
//   offer, inspection              sales_offers, sales_inspections
//   DI                             the transporter delivery sheet (Delivery.diNo) by invoice no.; the ERP copy keeps DI
//                                  quantities only, not DI numbers
//   invoice, FO, LR, truck         sale_bill_lines (LASER MFG SALE BILL sheet = supply history)
//   driver                         Delivery.driverPhone, else the freight auction truck (FdTruck) under the same FO
//   client contact                 the enquiry the quotation answered (enquiry.enquiry_from_email / enquiry_contact_no)
//   mails                          flow_mail_trail (Mail Documents mapping sheet + SFG uploads) by document no.,
//                                  mc_mails (MC / DI mails) by the numbers read in them

export const THREAD_STAGES = ["Quotation", "Contract", "Party PO", "MC", "Production order", "Offer", "Inspection", "DI", "Invoice"] as const;
export type ThreadStage = (typeof THREAD_STAGES)[number];

/** Document no. as the mail trail keys it: upper-case, no spaces. */
export const docKey = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, "").toUpperCase();

export type ThreadDocs = { stage: ThreadStage; no: string; note?: string }[];

/** Every document number of one item, stage by stage, without repeats. */
export function threadDocs(p: {
  quotationNo: string | null; contractNo: string; poNo: string | null; mcNos: string[]; prodOrders: string[];
  offerNos: string[]; inspectionNos: string[]; diNos: string[]; billNos: string[];
}): ThreadDocs {
  const out: ThreadDocs = [];
  const seen = new Set<string>();
  const add = (stage: ThreadStage, nos: (string | null)[]) => {
    for (const no of nos) {
      const k = docKey(no);
      if (k && !seen.has(k)) {
        seen.add(k);
        out.push({ stage, no: no!.trim() });
      }
    }
  };
  add("Quotation", [p.quotationNo]);
  add("Contract", [p.contractNo]);
  // "7300002983(BRIJ)." is written so on mails as "7300002983": key the PO on its number part too.
  add("Party PO", [p.poNo, p.poNo?.replace(/\(.*$/, "").replace(/\.+$/, "") ?? null]);
  add("MC", p.mcNos);
  add("Production order", p.prodOrders);
  add("Offer", p.offerNos);
  add("Inspection", p.inspectionNos);
  add("DI", p.diNos);
  add("Invoice", p.billNos);
  return out;
}

export type TrailMail = { orderKey: string; mailDate: string | null; subject: string | null; sender: string | null; docType: string | null; link: string | null; driveLink: string | null; fileName: string | null };
export type McMailRef = { gmailId: string; receivedAt: Date; subject: string; sender: string; topic: string; kind: string; threadId: string; contractNos: string[]; offerNos: string[]; inspectionNos: string[]; mcNos: string[]; prodOrders: string[] };

export type ThreadMail = { stage: ThreadStage; doc: string; date: string | null; subject: string; from: string; kind: string; url: string | null };

/** Mails tagged to the item's documents, newest first; one mail tagged to two documents shows under the later stage. */
export function threadMails(docs: ThreadDocs, trail: TrailMail[], mcMails: McMailRef[], mailUrl: (gmailId: string) => string): ThreadMail[] {
  const at = new Map(docs.map((d, i) => [docKey(d.no), { ...d, i }]));
  const best = new Map<string, ThreadMail & { i: number }>();
  const put = (id: string, m: ThreadMail & { i: number }) => {
    const was = best.get(id);
    if (!was || m.i > was.i) best.set(id, m);
  };
  for (const t of trail) {
    const d = at.get(docKey(t.orderKey));
    if (!d) continue;
    const url = t.link ?? t.driveLink;
    put(url ?? `${t.mailDate}|${t.subject}|${t.fileName}`, { stage: d.stage, doc: d.no, i: d.i, date: t.mailDate, subject: t.subject ?? t.fileName ?? "", from: t.sender ?? "", kind: t.docType ?? "", url });
  }
  for (const m of mcMails) {
    const nos = [...m.contractNos, ...m.mcNos, ...m.prodOrders, ...m.offerNos, ...m.inspectionNos];
    const hits = nos.map((n) => at.get(docKey(n))).filter((d) => !!d);
    if (!hits.length) continue;
    const d = hits.reduce((a, b) => (b.i > a.i ? b : a));
    put(`mc|${m.threadId}|${m.receivedAt.toISOString()}`, {
      stage: d.stage, doc: d.no, i: d.i, date: m.receivedAt.toISOString().slice(0, 10), subject: m.subject, from: m.sender,
      kind: `${m.topic === "di" ? "DI" : "MC"} ${m.kind.replace(/_/g, " ")}`, url: mailUrl(m.gmailId),
    });
  }
  return [...best.values()].map(({ i, ...m }) => (void i, m)).sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "") || a.subject.localeCompare(b.subject));
}

export type ClientContact = { email: string | null; phone: string | null; from: string | null };

/** The client's contact for a quotation: the enquiry it answered (sender mail, contact numbers). First enquiry with a mail wins. */
export function clientContact(enquiries: { docket_no: string; quotation_no: string | null; enquiry_from_email: string | null; enquiry_contact_no: string | null; enquiry_contact_person?: string | null }[], quotationNo: string | null): ClientContact {
  if (!quotationNo) return { email: null, phone: null, from: null };
  const mine = enquiries.filter((e) => (e.quotation_no ?? "").toUpperCase().split(/[\s,;/&]+/).includes(docKey(quotationNo)));
  const e = mine.find((x) => /@/.test(x.enquiry_from_email ?? "")) ?? mine[0];
  if (!e) return { email: null, phone: null, from: null };
  const email = (e.enquiry_from_email ?? "").match(/[^\s<>,;]+@[^\s<>,;]+\.[^\s<>,;]+/)?.[0]?.toLowerCase() ?? null;
  const phone = [e.enquiry_contact_person, e.enquiry_contact_no].filter((s) => s?.trim()).join(": ").replace(/\s+/g, " ").trim() || null;
  return { email, phone, from: `Enquiry ${e.docket_no}` };
}

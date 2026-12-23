import { z } from "zod";
import { db } from "@/lib/db";
import { addressIn, answerMail, asksOf, contractsIn } from "@/lib/mail/answer";
import { poNumber } from "@/lib/mail/match";
import { loadItems } from "@/lib/sales/data";
import { clientContact, docKey } from "@/lib/sales/thread";
import { jobAuthorized, unauthorized } from "@/lib/tender/sync/job-auth";

// Client mails answered from the order data (Puja, 23-Dec-26), for the n8n inbox triage with Authorization: Bearer JOB_SECRET.
//   POST { mails: [{ id, from, subject, text }] } -> { ok, asOf, answers: [...] }   Read only: nothing is mailed or saved here.
export const maxDuration = 60;

const Body = z.object({ mails: z.array(z.object({ id: z.string().max(60), from: z.string().max(400), subject: z.string().max(1000), text: z.string().max(8000) })).max(60) });

export async function POST(req: Request) {
  if (!jobAuthorized(req)) return unauthorized();
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ ok: false, error: "bad request" }, { status: 400 });
  // Most mails ask nothing the data can answer: do not read the tables for them.
  const mails = body.data.mails.filter((m) => asksOf(m.subject, m.text).length);
  if (!mails.length) return Response.json({ ok: true, asOf: null, answers: [] });

  const [{ items: views, pulledAt, today }, bills, contracts] = await Promise.all([
    loadItems(db),
    db.saleBillLine.findMany({ select: { billNo: true, billDate: true, contractNo: true, itemName: true, qty: true, um: true, transporter: true, lrNo: true, truckNo: true } }),
    db.salesContractLine.findMany({ select: { contractNo: true, quotationNo: true, poNo: true }, distinct: ["contractNo"] }),
  ]);
  const items = views.map((v) => ({ contractNo: v.contract.split(" / ")[0], party: v.party, poNo: v.poNo, item: v.item, um: v.um, ordered: v.ordered, toSupply: v.toSupply, status: v.status, nextCall: v.nextCall, ready: v.ready, readyNote: v.readyNote }));

  const hits = new Map(mails.map((m) => [m.id, contractsIn(m, items, bills)]));
  const named = new Set([...hits.values()].flatMap((h) => h.contracts));
  const mine = contracts.filter((c) => named.has(c.contractNo));
  const keysOf = (nos: string[]) => new Set([...mine.filter((c) => nos.includes(c.contractNo)).flatMap((c) => [c.contractNo, c.quotationNo, c.poNo, c.poNo && poNumber(c.poNo)]), ...bills.filter((b) => nos.includes(b.contractNo)).map((b) => b.billNo)].map((n) => docKey(n)).filter(Boolean));
  const quotations = mine.map((c) => c.quotationNo).filter((q): q is string => !!q);
  const [docs, enquiries] = await Promise.all([
    named.size ? db.flowMailTrail.findMany({ where: { goneAt: null, orderKey: { in: [...keysOf([...named])] } }, orderBy: { mailDate: "desc" }, select: { orderKey: true, mailDate: true, docType: true, fileName: true, sender: true, link: true, driveLink: true } }) : [],
    quotations.length ? db.enquiry.findMany({ where: { quotation_no: { not: null } }, select: { docket_no: true, quotation_no: true, enquiry_from_email: true, enquiry_contact_no: true } }) : [],
  ]);

  const answers = mails.map((m) => {
    const nos = hits.get(m.id)!.contracts;
    const keys = keysOf(nos);
    const own = docs.filter((d) => keys.has(docKey(d.orderKey)));
    const known = [...own.map((d) => addressIn(d.sender)), ...mine.filter((c) => nos.includes(c.contractNo)).map((c) => clientContact(enquiries, c.quotationNo).email)];
    return answerMail(m, items, bills, own, known, today);
  });
  return Response.json({ ok: true, asOf: pulledAt, answers: answers.filter((a) => a.contracts.length) });
}

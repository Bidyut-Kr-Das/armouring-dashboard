import { jobAuthorized, unauthorized } from "@/lib/tender/sync/job-auth";
import { db } from "@/lib/db";
import { addressesFor, buildNotices, logisticsByBill, NOTICE_SETTING, noticeSettingFrom } from "@/lib/sales/dispatch-notice";
import { clientContact } from "@/lib/sales/thread";
import { switchedOff } from "@/lib/connectors";

// Dispatch intimation to clients after invoicing (user, 18-Dec-26), for the outside scheduler with Authorization: Bearer JOB_SECRET.
// Run it after the sale-bill sync (lib/sales/sale-bills.ts):
//   GET  /api/jobs/dispatch-notice   the notices that would go now, and the ones blocked for want of a client address – nothing is sent.
//   POST /api/jobs/dispatch-notice   sends them, only while the setting dispatch_notice is { enabled: true } (off until a person
//                                    switches it on); each invoice once, logged in dispatch_notice; a failed send is tried again next run.
export const maxDuration = 120;

async function plan() {
  const setting = noticeSettingFrom((await db.setting.findUnique({ where: { key: NOTICE_SETTING } }))?.value);
  const [lines, contracts, done] = await Promise.all([
    db.saleBillLine.findMany({ where: setting.from ? { billDate: { gte: new Date(`${setting.from}T00:00:00Z`) } } : undefined }),
    db.salesContractLine.findMany({ select: { contractNo: true, party: true, quotationNo: true, owner: true }, distinct: ["contractNo"] }),
    db.dispatchNotice.findMany({ where: { status: "sent" }, select: { billNo: true } }),
  ]);
  const party = new Map(contracts.map((c) => [c.contractNo, c.party ?? ""]));
  // Logistics side of each invoice: delivery sheet by invoice no., auction trucks by FO no.
  const billNos = [...new Set(lines.map((l) => l.billNo))];
  const foNos = [...new Set(lines.map((l) => l.foNo).filter((f): f is string => !!f))];
  const [deliveries, placed] = await Promise.all([
    db.delivery.findMany({ where: { invoiceNo: { in: billNos } }, select: { invoiceNo: true, diNo: true, driverPhone: true } }),
    db.fdTruck.findMany({ where: { allotment: { cancelledAt: null, fo: { foNo: { in: foNos } } } }, select: { truckNo: true, driverMobile: true, allotment: { select: { fo: { select: { foNo: true } } } } } }),
  ]);
  const trucks = placed.flatMap((t) => (t.allotment.fo ? [{ foNo: t.allotment.fo.foNo, truckNo: t.truckNo, driverMobile: t.driverMobile }] : []));
  const logistics = logisticsByBill(lines, deliveries, trucks);
  // Client address when the setting names none for the PO or party: the mail of the enquiry the contract's quotation answered.
  const quotations = [...new Set(contracts.map((c) => c.quotationNo).filter((q): q is string => !!q))];
  const enquiries = quotations.length ? await db.enquiry.findMany({ where: { quotation_no: { not: null } }, select: { docket_no: true, quotation_no: true, enquiry_from_email: true, enquiry_contact_no: true } }) : [];
  const byContract = new Map(contracts.map((c) => [c.contractNo, c]));
  for (const l of lines) {
    const c = byContract.get(l.contractNo);
    if (!c || addressesFor(setting, c.party ?? "", l.poNo).length) continue;
    const email = clientContact(enquiries, c.quotationNo).email;
    if (email && l.poNo) setting.to[l.poNo.toUpperCase().replace(/[^A-Z0-9]+/g, "")] = [email];
  }
  // Account class per contract from the SC report sheet (government clients are not mailed).
  const sc = await db.sheetSnapshot.findMany({ where: { sheet_key: "SC_MC_IC", tab_name: "SC REPORT" }, select: { data: true } });
  const cls = new Map<string, string>();
  for (const r of sc) {
    const d = r.data as Record<string, unknown>;
    const c = String(d["Contract Number"] ?? "").trim().toUpperCase(), k = String(d["Account Class"] ?? "").trim();
    if (c && k && k !== "0") cls.set(c, k);
  }
  const meta = new Map(contracts.map((c) => [c.contractNo, { owner: c.owner, accountClass: cls.get(c.contractNo.toUpperCase()) ?? null }]));
  return { setting, notices: buildNotices(lines, party, new Set(done.map((d) => d.billNo)), setting, logistics, meta) };
}

export async function GET(req: Request) {
  if (!jobAuthorized(req)) return unauthorized();
  const { setting, notices } = await plan();
  return Response.json({ ok: true, enabled: setting.enabled, from: setting.from, sent: 0, ready: notices.filter((n) => !n.blocked), blocked: notices.filter((n) => n.blocked).map((n) => ({ key: n.key, party: n.party, poNo: n.poNo, bills: n.bills, diNos: n.diNos, why: n.blocked })) });
}

export async function POST(req: Request) {
  if (!jobAuthorized(req)) return unauthorized();
  const off = await switchedOff("dispatch-notice");
  if (off) return off;
  const { setting, notices } = await plan();
  if (!setting.enabled) return Response.json({ ok: true, sent: 0, reason: `Dispatch intimation is switched off (setting ${NOTICE_SETTING}).` });
  if (!setting.from) return Response.json({ ok: false, sent: 0, reason: `Set "from" (yyyy-mm-dd) in setting ${NOTICE_SETTING} before switching on, so old dispatches are not mailed.` }, { status: 400 });
  const { sendMail } = await import("@/lib/tender/price-move");
  const results: { key: string; to: string; bills: number; ok: boolean; detail: string }[] = [];
  for (const n of notices.filter((x) => !x.blocked)) {
    const to = n.to.join(", ");
    let status = "sent", messageId: string | null = null, error: string | null = null;
    try {
      messageId = await sendMail({ to, cc: n.cc.join(", "), subject: n.subject, body: n.body, ref: `dispatch-notice-${n.key}` });
    } catch (e) {
      status = "failed";
      error = (e as Error).message.slice(0, 500);
    }
    for (const billNo of n.bills)
      await db.dispatchNotice.upsert({ where: { billNo }, create: { billNo, noticeKey: n.key, sentTo: to, status, messageId, error }, update: { sentTo: to, status, messageId, error, at: new Date() } });
    results.push({ key: n.key, to, bills: n.bills.length, ok: status === "sent", detail: messageId ?? error ?? "" });
  }
  const ok = results.every((r) => r.ok);
  return Response.json({ ok, sent: results.filter((r) => r.ok).length, blocked: notices.filter((n) => n.blocked).length, results }, { status: ok ? 200 : 502 });
}

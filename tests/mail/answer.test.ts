import { describe, expect, it } from "vitest";
import { answerMail, asksOf, contractsIn, knownSender, type AnswerBill, type AnswerItem } from "../../lib/mail/answer.ts";

const item = (o: Partial<AnswerItem> = {}): AnswerItem => ({ contractNo: "S426Y-00084", party: "ABC INFRA LTD", poNo: "7300002983(BRIJ).", item: "AAAC Panther", um: "KM", ordered: 100, toSupply: 40, status: "In production", nextCall: "2027-01-05", ready: "Ready by call", readyNote: "Club & Run expects it ready 2027-01-02.", ...o });
const bill: AnswerBill = { billNo: "LP26Y-04087", billDate: new Date("2026-12-10T00:00:00Z"), contractNo: "S426Y-00084", itemName: "AAAC Panther", qty: 60, um: "KM", transporter: "OLSC", lrNo: "LR9", truckNo: "WB11D6557" };
const mail = { id: "m1", from: "Ravi <ravi@abcinfra.com>", subject: "PO 7300002983 - delivery schedule", text: "Dear Sir, please share the delivery date of the balance quantity." };
const known = ["puja.agarwal@laserpowerinfra.com", "stores@abcinfra.com"];
const run = (m = mail, i = [item()], k: string[] = known) => answerMail(m, i, [bill], [], k, "2026-12-23");

describe("mail answers from the order data", () => {
  it("drafts a tentative date from the plan and says the official schedule follows", () => {
    const a = run();
    expect(a.reply).toContain("60 KM supplied, balance 40 KM; tentative inspection date 05-Jan-2027");
    expect(a.reply).toContain("official schedule will follow");
    expect(a.reply).toContain("Laser Power & Infra Limited");
  });
  it("never tells the client of a shortage or delay, and quotes no date then", () => {
    for (const ready of ["Late", "Stock short", "No ready date"]) {
      const a = run(mail, [item({ ready, readyNote: "Requested 40, stock 3, short." })]);
      expect(a.reply).not.toMatch(/short|late|stock|05-Jan/i);
      expect(a.forPuja.join(" ")).toMatch(/short/);
    }
    expect(run(mail, [item({ nextCall: "2026-12-01" })]).reply).not.toContain("01-Dec");
  });
  it("drafts nothing for a sender not on the order, or for staff", () => {
    expect(run({ ...mail, from: "x@other.com" }).reply).toBeNull();
    expect(run({ ...mail, from: "a@laserpowerinfra.com" }).reply).toBeNull();
    expect(knownSender("someone@gmail.com", ["other@gmail.com"])).toBe(false);
    expect(knownSender("evil@xabcinfra.com", ["ravi@abcinfra.com"])).toBe(false);
  });
  it("gives invoice and LR details when an invoice is named", () => {
    const a = run({ ...mail, subject: "LR copy LP26Y-04087", text: "Kindly share the LR details and vehicle number." });
    expect(a.reply).toContain("Invoice LP26Y-04087 dated 10-Dec-2026");
    expect(a.reply).toContain("LR LR9, vehicle WB11D6557");
  });
  it("leaves price talk, complaints and mails without an order no. alone", () => {
    expect(asksOf("Revised quotation", "please share revised rates and delivery date")).toEqual([]);
    expect(asksOf("Provide the PV calculation along with IEEMA", "Please provide. Actual Delivery Date 10-12-2026")).toEqual([]);
    expect(asksOf("Complaint", "please update status of defective drum")).toEqual([]);
    expect(run({ ...mail, subject: "delivery date please" }).contracts).toEqual([]);
  });
  it("answers nothing when the numbers belong to two clients", () => {
    expect(run({ ...mail, text: `${mail.text} also S426Y-00099` }, [item(), item({ contractNo: "S426Y-00099", party: "XYZ", poNo: null })]).contracts).toEqual([]);
  });
  it("reads the quoted history only when the new part names no order", () => {
    const items = [item(), item({ contractNo: "S426Y-00099", poNo: "8800001111" })];
    expect(contractsIn({ subject: "Re: 8800001111", text: "status?\nOn Mon, 1 Dec 2026 A wrote:\n> 7300002983" }, items, []).contracts).toEqual(["S426Y-00099"]);
    expect(contractsIn({ subject: "Re: order", text: "status?\nOn Mon, 1 Dec 2026 A wrote:\n> 7300002983" }, items, []).contracts).toEqual(["S426Y-00084"]);
  });
});

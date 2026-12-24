import { describe, expect, it } from "vitest";
import { notifyOf, saidOf } from "../../lib/escalation/notify.ts";
import { escalationNotice, reminderNotice } from "../../lib/drum-purchase/po-notify.ts";

const SITE = "https://example.test";
const line = (poNo: string, itemName: string, pending: number, daysOverdue: number) => ({ poNo, itemName, ordered: 150, pending, due: "2026-12-15", daysOverdue });

describe("escalation messages", () => {
  it("is off until someone switches it on, and says in words what went", () => {
    expect(notifyOf(null)).toEqual({ mode: "off", testUserId: null });
    expect(notifyOf({ mode: "loud", testUserId: 7 })).toEqual({ mode: "off", testUserId: null });
    expect(notifyOf({ mode: "test", testUserId: "u1" })).toEqual({ mode: "test", testUserId: "u1" });
    expect(saidOf(["mail", "WhatsApp"], [], null)).toBe("Mail and WhatsApp sent");
    expect(saidOf(["mail"], ["WhatsApp (no mobile number on the user)"], null)).toBe("Mail sent; not sent: WhatsApp (no mobile number on the user)");
    expect(saidOf([], ["mail (the mail service did not take it)"], "Asha")).toBe("Test to Asha: nothing sent; not sent: mail (the mail service did not take it)");
  });

  it("tells the person a late PO is escalated to: the PO, each line, who escalated it, where to confirm", () => {
    const n = escalationNotice("Sanjay", "Abhirup", 1, [line("PF26Y-00776", "WOODEN FLANGE-74", 50, 8), line("PF26Y-00776", "INNER LEGGING 28", 150, 3)], SITE);
    expect(n.ref).toBe("po-escalation-PF26Y-00776-L1-2026-12-15");
    expect(n.subject).toBe("Escalation: drum material PO PF26Y-00776 not delivered, 8 days past its due date");
    expect(n.body).toContain("Dear Sanjay,\n\nAbhirup has escalated this purchase order to you: the material has not come.");
    expect(n.body).toContain("- WOODEN FLANGE-74: 50 of 150 not received, due 15-Dec-26 (8 days overdue)\n- INNER LEGGING 28: 150 of 150 not received, due 15-Dec-26 (3 days overdue)");
    expect(n.body).toContain(`on the dashboard (${SITE}/purchase/packing-material/drum?tab=late), or by telling Abhirup.`);
    expect(n.text.split("\n")[0]).toBe("*Escalation to you: drum material PO PF26Y-00776 is not delivered*");
    expect(n.text).toContain("Escalated by Abhirup.");
  });

  it("reminds once for all the POs still not confirmed; a long WhatsApp list is cut, the mail is not", () => {
    const one = reminderNotice("MD", 2, "2026-12-23", [{ ...line("PF26Y-1", "FLANGE", 10, 9), escalatedOn: "2026-12-20" }], SITE);
    expect(one.ref).toBe("po-reminder-2026-12-23-L2");
    expect(one.subject).toBe("Reminder: 1 drum material PO escalated to you is not confirmed");
    expect(one.body).toContain("PO PF26Y-1 (escalated 20-Dec-26)\n- FLANGE: 10 of 150 not received");
    const many = reminderNotice("MD", 2, "2026-12-23", Array.from({ length: 11 }, (_, i) => ({ ...line(`PF26Y-${i < 2 ? 1 : i}`, `ITEM ${i}`, 5, 9), escalatedOn: "2026-12-20" })), SITE);
    expect(many.subject).toBe("Reminder: 10 drum material POs escalated to you are not confirmed"); // two lines of one PO
    expect(many.text).toContain("and 3 more on the dashboard");
    expect(many.text).not.toContain("ITEM 10");
    expect(many.body).toContain("ITEM 10");
  });
});

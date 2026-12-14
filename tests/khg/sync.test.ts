import { describe, expect, it } from "vitest";
import { addedBy, countryOf, istTime, itemPrices, mdDecision, pendingStatus, phoneOf, replyOf, vendorRow } from "../../lib/khg/parse.ts";
import { planLoad } from "../../lib/khg/sync.ts";

describe("KHG website database – reading the Capital Goods Vendor Master", () => {
  it("reads the sheet's dates as IST and its wording as the database's values", () => {
    expect(istTime("20-Oct-2026 15:51")).toBe("2026-10-20T15:51:00+05:30");
    expect(istTime("20-Oct-2026 17:02 IST")).toBe("2026-10-20T17:02:00+05:30");
    expect(istTime("12-Dec-2026")).toBe("2026-12-12");
    expect(istTime("")).toBeNull();
    expect(addedBy("Claude (contacts 13-Dec)")).toBe("Claude");
    expect(addedBy("")).toBe("Manual");
    expect(pendingStatus("Reminder sent")).toBe("Sent");
    expect(pendingStatus("Draft – waiting for MD approval")).toBe("Open");
    expect(mdDecision("SEND – confirmed by MD 13-Dec-2026 10:41 – Mail only")).toBe("SEND confirmed");
    expect(mdDecision("SENT – MD said send 13-Dec-2026 11:51 – Mail only")).toBe("SEND confirmed");
    expect(mdDecision("NO FURTHER REMINDER – MD 13-Dec-2026 11:50")).toBe("NO FURTHER REMINDER");
    expect(mdDecision("")).toBeNull();
    expect(replyOf("Replied 28-Oct-2026 15:15 – from X <x@y.com>")).toEqual({ status: "Replied", at: "2026-10-28T15:15:00+05:30" });
  });
  it("never stores an IndiaMART call-forward number or a sheet error as a phone, and does not guess a country", () => {
    expect(phoneOf("+91 7942542023")).toBeNull();
    expect(phoneOf("08047819470")).toBeNull();
    expect(phoneOf("#ERROR!")).toBeNull();
    expect(phoneOf("+91 89180 58581 / +91 87591 41999")).toBe("+91 89180 58581 / +91 87591 41999");
    expect(countryOf("Zhejiang", null, null)).toBe("China");
    expect(countryOf("West Bengal", null, null)).toBe("India");
    expect(countryOf(null, null, "To confirm")).toBeNull();
  });
  it("maps a vendor tab row by its headers; other columns go to attrs", () => {
    const h = ["S.No", "Company", "City", "Region", "Product listed", "Phone", "Source", "Email", "Contact source", "Added by"];
    const v = vendorRow(h, ["1", "Ayushman Enterprises", "New Delhi", "Delhi NCR", "Wire Spooler Machine", "+91 7942542023", "IndiaMART", "a@b.com", "https://x.com/a", "ChatGPT"])!;
    expect(v).toMatchObject({ company: "Ayushman Enterprises", sno: 1, what_they_make: "Wire Spooler Machine", phone: null, phoneRefused: true, found_via: "IndiaMART", source_url: "https://x.com/a", added_by: "ChatGPT", email: "a@b.com" });
    expect(v.attrs).toMatchObject({ Region: "Delhi NCR", "Phone (IndiaMART call-forward, not used)": "+91 7942542023" });
    expect(vendorRow(h, ["2", "", "Delhi"])).toBeNull();
  });
  it("splits item-wise prices", () => {
    expect(itemPrices("Pay-off | 2 | 550000 ; Take-up (2600 flange) | 2 | 750000 ; bad | x | 1")).toEqual([
      { item: "Pay-off", qty: 2, rate: 550000 },
      { item: "Take-up (2600 flange)", qty: 2, rate: 750000 },
    ]);
  });
  it("plans one vendor per company over all tabs, keeps the Mail Log thread as the key, and counts what it skips", () => {
    const p = planLoad([
      { tab: "EOT Cranes", rows: [["S.No", "Company", "City", "Email", "Added by"], ["1", "Reva Industries", "", "reva@x.com", "Claude"], ["2", "Reva Industries", "", "", ""]] },
      { tab: "Cable Machinery", rows: [["S.No", "Company", "City"], ["1", "Reva Industries", "Faridabad"]] },
      { tab: "Mail Log", rows: [["S.No", "Date & time (IST)", "Company", "Sent to", "Mail type", "Sent from", "Status", "Gmail thread ID", "Reply status"], ["1", "13-Dec-2026 10:00", "Reva Industries", "reva@x.com", "RFQ – EOT Cranes", "purchase3@laserpowerinfra.com", "Sent", "1a15e62ab9a3c1a7", "Awaiting reply"], ["2", "13-Dec-2026 10:00", "Reva Industries", "reva@x.com", "RFQ – EOT Cranes", "", "Sent", "1a15e62ab9a3c1a7", ""]] },
      { tab: "App – RFQ Vendors", rows: [["Gmail thread ID"], ["1a15e62ab9a3c1a7", "EOT", "Reva", "Offer received", "4200000", "", "", "12-Dec-2026", "", "", "", "", "Crane 15 T | 3 | 1400000"], ["1a0000000000000f", "EOT", "Other"]] },
      { tab: "App – Pending Items", rows: [["ID"], ["P1", "Reply to Reva", "Reva Industries", "EOT Cranes (CCV building)", "Open", "⚠ Needs MD input. Thread 1a15e62ab9a3c1a7.", "", "", "Vendor asked us – we must reply"]] },
    ]);
    expect(p.vendors).toHaveLength(1);
    expect(p.vendors[0]).toMatchObject({ company: "Reva Industries", city: "Faridabad", email: "reva@x.com" });
    expect(p.listings.map((l) => l.tab)).toEqual(["EOT Cranes", "Cable Machinery"]);
    expect(p.mails).toHaveLength(1);
    expect(p.rfqNames).toEqual(["RFQ – EOT Cranes"]);
    expect(p.rfq).toHaveLength(1);
    expect(p.prices).toEqual([{ gmail_thread_id: "1a15e62ab9a3c1a7", item: "Crane 15 T", qty: 3, rate_each: 1400000 }]);
    expect(p.pending[0]).toMatchObject({ pending_id: "P1", needs_md_input: true, gmail_thread_id: "1a15e62ab9a3c1a7", status: "Open" });
    expect(p.skipped).toMatchObject({ "same company twice in one vendor tab": 1, "Mail Log row repeating a thread id (first row kept)": 1, "RFQ Vendors row whose thread is not in the Mail Log": 1 });
  });
});

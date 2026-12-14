// Guide section 4 with the review's own numbers (01 Project Context sections 3, 4, 6; Rs crore). Where the guide's
// proposed formula does not give the review's headline, the test says so: those measures stay "to confirm".
import { describe, expect, it } from "vitest";
import { actualOs, balanceToBill, billBalance, billWiseOs, checkedTotal, contractorGap, daysOpen, excessPaid, fundRequirement, RATE_MISSING, sharePct, valueAddPct } from "../../lib/dist/formulas.ts";
import { tallyLines, REVIEW_30_OCT as R } from "../../lib/dist/tally.ts";
import type { Totals } from "../../lib/dist/data.ts";

const r2 = (n: number) => Math.round(n * 100) / 100;

describe("bill balance and bill-wise OS", () => {
  it("billed − allocated is the review's bill-wise OS: 2,262.66 − 1,406.09 = 856.57", () => {
    expect(r2(billBalance({ amount: 2262.66, allocated: 1406.09, cn: 0, dn: 0 }))).toBe(R.billWiseOs);
  });
  it("the proposed − CN + DN on top does not tally (606.09, not 856.57): to confirm whether notes are already in allocated", () => {
    expect(r2(billBalance({ amount: 2262.66, allocated: 1406.09, cn: 319.76, dn: 69.28 }))).toBe(606.09);
  });
  it("bill-wise OS counts only balances above zero", () => {
    expect(billWiseOs([6, 0, 2, -1.5])).toBe(8);
  });
});

describe("Actual OS (to confirm)", () => {
  const p = { billWise: 856.57, retention: 479.52, unallocated: 355.65, advance: 47.25 };
  it("without the advance gives the review's 980.44", () => expect(r2(actualOs(p, false))).toBe(R.actualOs));
  it("the guide's formula (less advance with client) gives 933.19, not 980.44", () => expect(r2(actualOs(p, true))).toBe(933.19));
});

describe("other measures", () => {
  it("days open: JP223-00610 was 1,306 days open on 30-Oct-26", () => expect(daysOpen("2026-10-30", "2023-04-03")).toBe(1306));
  it("balance to bill = LOA − billed: 6,033.89 − 4,442.24 = 1,591.65 (the review shows 1,593.66: to confirm)", () => {
    expect(r2(balanceToBill(6033.89, 4442.24))).toBe(1591.65);
  });
  it("retention by type and the JVs add up to their headlines", () => {
    expect(r2(R.retInterim + R.retFinal + R.retErection)).toBe(R.retention);
    expect(r2(R.jvP + R.jvNp)).toBe(R.jv);
  });
  it("value-add %: a missing sale rate reads 'rate missing', never −100%; no cost gives no %", () => {
    expect(valueAddPct(null, 500)).toBe(RATE_MISSING);
    expect(valueAddPct(120, 100)).toBeCloseTo(20);
    expect(valueAddPct(0, 100)).toBe(-100); // cost booked, sale not booked (DP-D-01): a real −100%
    expect(valueAddPct(100, 0)).toBeNull();
    expect(valueAddPct(100, null)).toBeNull();
  });
  it("contractor gap: Gorakhpur PG clamp billed 14,308 against 3,312 issued; bills 270.33 against consumption 218.52", () => {
    expect(contractorGap(14308, 3312)).toBe(10996);
    expect(r2(contractorGap(270.33, 218.52))).toBe(51.81);
  });
  it("without-material contractors: paid 26.85 on bills of 24.30 = 2.55 excess, and no fund requirement (the review showed 5.71)", () => {
    expect(r2(excessPaid(26.85, 24.3))).toBe(2.55);
    expect(fundRequirement(24.3, 26.85)).toBe(0);
    expect(excessPaid(20, 24.3)).toBe(0);
    expect(r2(fundRequirement(24.3, 20))).toBe(4.3);
  });
  it("DP-E-01: a negative total and a share above 100% are not shown", () => {
    expect(checkedTotal(-13179)).toBeNull();
    expect(checkedTotal(0)).toBe(0);
    expect(sharePct(2190, 100)).toBeNull();
    expect(sharePct(25, 100)).toBe(25);
    expect(sharePct(5, 0)).toBeNull();
  });
});

describe("P0 tally sheet", () => {
  const cr = (n: number) => n * 1e7;
  // Totals that would give the review's headlines; credit / debit notes with no PV part.
  const t: Totals = {
    loa: cr(R.loa), billed: cr(R.billed), billWiseOs: cr(R.billWiseOs), billedOpen: cr(R.billedOpen), allocatedOpen: cr(R.allocatedOpen), openBills: 0, yetToDo: 0, yetToDoOs: 0, noOwner: 0,
    retInterim: cr(R.retInterim), retFinal: cr(R.retFinal), retErection: cr(R.retErection), cn: cr(R.creditNotes), dn: cr(R.debitNotes), pvCn: 0, pvDn: 0,
    received: cr(R.received), receivedToday: 0, receivedMonth: 0, received30: 0, allocatedReceipts: cr(R.received - R.unallocated), jvP: cr(R.jvP), jvNp: cr(R.jvNp), paidContractors: cr(R.paidContractors), openFlags: 0,
  };
  const lines = tallyLines(t);
  const of = (name: string) => lines.find((l) => l.line === name)!;
  it("matches every headline that is a plain sum, to the paisa of a crore", () => {
    for (const l of lines.filter((x) => x.ours !== null && x.line !== "Balance to bill")) expect(l.diff, l.line).toBe(0);
    expect(lines.length).toBe(21);
  });
  it("shows the two lines it cannot work out, with why, and the balance-to-bill difference of 2.01", () => {
    expect(of("Advance with client").ours).toBeNull();
    expect(of("Net investment")).toMatchObject({ ours: null, note: "formula to confirm (guide section 4)" });
    expect(of("Balance to bill")).toMatchObject({ ours: 1591.65, diff: -2.01 });
    expect(of("Actual OS").ours).toBe(980.44);
  });
});

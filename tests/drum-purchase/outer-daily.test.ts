// Guide of 23-Dec-26: outer leggings (3.1), the Samrat sheet read on every sync (3A.1), the purchase person's daily list
// (section 10, step 6) and the invoice photos kept in Google Drive (user, 24-Dec-26).
import { describe, expect, it } from "vitest";
import { dailyNotice, type DailyIn } from "../../lib/drum-purchase/daily-list.ts";
import { driveId, photoType } from "../../lib/drum-purchase/invoice-photo.ts";
import { orderDrumsOf } from "../../lib/drum-purchase/order-drums.ts";
import { notRequired, outerLine } from "../../lib/drum-purchase/outer.ts";

const S = { battenCftPerDay: 1500 };

describe("outer leggings", () => {
  const line = { flag: "HARD WOOD OL", drums: 40, cftPerDrum: 80, diDate: "2027-01-20", inspection: null, hold: false, covered: false };
  it("needs them by the DI date less the fitting days (1 day per 1500 CFT, rounded up)", () => {
    expect(outerLine(line, S)).toEqual({ cft: 3200, needBy: "2027-01-17", status: "To arrange" });
  });
  it("never before the inspection: the leggings go on after it", () => {
    expect(outerLine({ ...line, inspection: "2027-01-19" }, S).needBy).toBe("2027-01-19");
    expect(outerLine({ ...line, inspection: "2027-01-10" }, S).needBy).toBe("2027-01-17");
  });
  it("a blank flag is not decided, never not required; with no DI date the line is provisional; a client's hold stops it", () => {
    expect(outerLine({ ...line, flag: null }, S).status).toBe("Not decided");
    expect(outerLine({ ...line, flag: "  " }, S).status).toBe("Not decided");
    expect(outerLine({ ...line, diDate: null }, S)).toEqual({ cft: 3200, needBy: null, status: "Provisional (no DI)" });
    expect(outerLine({ ...line, hold: true }, S).status).toBe("On hold – client");
    expect(outerLine({ ...line, covered: true }, S).status).toBe("Covered");
    expect([notRequired("NOT REQUIRED"), notRequired(null), notRequired("HARD WOOD OL")]).toEqual([true, false, false]);
  });
  it("has no CFT while the drum BOM gives none for the drum", () => {
    expect(outerLine({ ...line, cftPerDrum: null }, S).cft).toBeNull();
  });
});

describe("the Samrat sheet's rows", () => {
  it("reads column A against AO:AU, past the two header rows; a blank flag stays blank; a key written twice keeps the lower row", () => {
    const a = [[], ["Contract No+ item"], [], ["TC00Y-00003FA9900001"], [""], ["TD00Y-00027FC9900002"], ["TC00Y-00003FA9900001"]];
    const b = [[], ["Packing Leanth"], [], [500, "", "WOODEN", "MD9900068", "DRUM - 54 X 20 X 36 X 2.5", "", "HARD WOOD OL"], [], ["1,000", "", "", "MD9900015"], [500, "", "WOODEN", "MD9900068", "DRUM - 54 X 20 X 36 X 2.5", "", "NOT REQUIRED"]];
    expect(orderDrumsOf(a, b)).toEqual([
      { key: "TC00Y-00003FA9900001", packLength: 500, drumType: "WOODEN", drumCode: "MD9900068", drumName: "DRUM - 54 X 20 X 36 X 2.5", outerFlag: "NOT REQUIRED" },
      { key: "TD00Y-00027FC9900002", packLength: 1000, drumType: null, drumCode: "MD9900015", drumName: null, outerFlag: null },
    ]);
  });
});

describe("the daily list", () => {
  const nothing: DailyIn = { notApproved: [], notOrdered: [], poAwaited: [], late: [] };
  it("is not sent on a day nothing waits", () => {
    expect(dailyNotice("Purchase Person", "2026-12-24", nothing, "https://x")).toBeNull();
  });
  it("lists the four parts with their counts, and only the parts that have lines", () => {
    const n = dailyNotice(
      "Purchase Person",
      "2026-12-24",
      {
        ...nothing,
        notOrdered: [{ reqNo: 492, plant: "kgp", item: "WOODEN FLANGE-48 X 2.25 X C18", toOrder: 500, unit: "NO", orderBy: "2026-12-19", urgency: "Late" }],
        late: [{ orderNo: "DO-9", poNo: "PF26Y-777", vendor: "Vendor A", item: "INNER LEGGING 32 x 30", balance: 200.5, unit: "CFT", promised: "2026-12-20", daysLate: 4 }],
      },
      "https://x",
    )!;
    expect(n.subject).toBe("Drum purchase today, 24-Dec-26: 1 not ordered, 1 late");
    expect(n.body).toContain("Approved, not ordered (1) – https://x/purchase/packing-material/drum/to-order\n- Req 492 · Kharagpur · 500 NO WOODEN FLANGE-48 X 2.25 X C18 · order by 19-Dec-26 (Late)");
    expect(n.body).toContain("- DO-9 · PO PF26Y-777 · Vendor A · 200.5 CFT INNER LEGGING 32 x 30 still to come · promised 20-Dec-26, 4 days late");
    expect(n.body).not.toContain("PO awaited");
    expect(n.ref).toBe("drum-daily-2026-12-24");
  });
  it("keeps a WhatsApp message short: five lines of a part, the rest counted", () => {
    const many = Array.from({ length: 8 }, (_, i) => ({ orderNo: `DO-${i}`, vendor: "V", item: "x", qty: 1, unit: "NO", orderedOn: "2026-12-23" }));
    const text = dailyNotice("N", "2026-12-24", { ...nothing, poAwaited: many }, "https://x")!.text.split("\n");
    expect(text.filter((l) => l.startsWith("DO-")).length).toBe(5);
    expect(text).toContain("and 3 more");
  });
});

describe("invoice photos in Google Drive", () => {
  it("takes only a Drive link of the form the app stores", () => {
    expect(driveId("https://drive.google.com/open?id=1e9TW64HhUVFYBt3oubDVCurGnLIyMkMi")).toBe("1e9TW64HhUVFYBt3oubDVCurGnLIyMkMi");
    for (const bad of ["purchase/drum-invoice/1-2.jpg", "https://evil.example/open?id=1e9TW64HhUVFYBt3oubDVCurGnLIyMkMi", "https://drive.google.com/open?id=abc&x=1", null]) expect(driveId(bad)).toBeNull();
  });
  it("tells a picture by its first bytes, not by the type the browser sent", () => {
    const bytes = (...b: number[]) => new Uint8Array([...b, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(photoType(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe("image/jpeg");
    expect(photoType(bytes(0x89, 0x50, 0x4e, 0x47))).toBe("image/png");
    expect(photoType(new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 "))).toBe("image/webp");
    expect(photoType(new TextEncoder().encode("<html><script>"))).toBeNull();
    expect(photoType(new TextEncoder().encode("%PDF-1.7 ......"))).toBeNull();
  });
});

describe("the daily list's wording", () => {
  it("links each plant's requisitions for what is not approved, and says plainly when there is no date to order by", () => {
    const n = dailyNotice(
      "N",
      "2026-12-24",
      {
        notApproved: [{ reqNo: 477, plant: "kgp", item: "WOODEN FLANGE", qty: 163, unit: "NO", raised: "2026-12-24" }, { reqNo: 501, plant: "dhulagori", item: "INNER LEGGING", qty: 300, unit: "CFT", raised: null }],
        notOrdered: [{ reqNo: 494, plant: "dhulagori", item: "OUTER LEGGING", toOrder: 1000, unit: "CFT", orderBy: null, urgency: "No date" }],
        poAwaited: [{ orderNo: "DO-2", vendor: "V", item: "x", qty: 80, unit: "NO", orderedOn: "2026-12-24" }],
        late: [],
      },
      "https://x",
    )!;
    expect(n.subject).toBe("Drum purchase today, 24-Dec-26: 2 not approved, 1 not ordered, 1 PO awaited");
    expect(n.body).toContain("Not approved (2) – https://x/kgp/drum-purchase/requisitions , https://x/dhulagori/drum-purchase/requisitions\n- Req 477 · Kharagpur · 163 NO WOODEN FLANGE · raised 24-Dec-26");
    expect(n.body).toContain("- Req 494 · Poly Park · 1000 CFT OUTER LEGGING · no date to order by");
  });
});

import { describe, expect, it } from "vitest";
import { day, drums, nos, toDelivery } from "../../lib/logistics/delivery-import.ts";

describe("delivery log import", () => {
  it("reads the log's date shapes", () => {
    expect(day("11-Jan-22")).toBe("2022-01-11");
    expect(day("18-05-2026")).toBe("2026-05-18");
    expect(day("2026-05-18")).toBe("2026-05-18");
    expect(day("31-13-2026")).toBeNull();
    expect(day("")).toBeNull();
  });
  it("splits several nos in one cell and drops 0", () => {
    expect(nos("LP22Y-00758\n  lp22y-00759")).toEqual(["LP22Y-00758", "LP22Y-00759"]);
    expect(nos("FO22N-00068/FO22N-00069")).toEqual(["FO22N-00068", "FO22N-00069"]);
    expect(nos("0")).toEqual([]);
  });
  it("keeps the drum count, not a mangled cell", () => {
    expect(drums("20 DRUMS")).toBe(20);
    expect(drums("08 DRUM")).toBe(8);
    expect(drums("9 DRUMS#NA")).toBe(9);
    expect(drums("4-Jan-5")).toBeNull();
  });
  it("links the first no and notes the rest", () => {
    const d = toDelivery({ invoiceNo: "LP22Y-00082 LP22Y-00084", diNo: "", freightOrder: "FO1-1", deliveryStatus: "DELIVERED", remarks: "ok" });
    expect(d.row).toMatchObject({ invoiceNo: "LP22Y-00082", diNo: null, foNo: "FO1-1", status: "delivered", remarks: "ok | Invoices: LP22Y-00082 LP22Y-00084" });
    expect(d.invoiceNos).toHaveLength(2);
  });
});

import { describe, expect, it } from "vitest";
import { parseEdit } from "../../lib/logistics/delivery-edit.ts";

describe("delivery edits", () => {
  it("writes each editable column to its field", () => {
    expect(parseEdit("invoiceNo", " lp26y-00588 ")).toEqual({ field: "invoiceNo", kind: "invoice", value: "LP26Y-00588" });
    expect(parseEdit("deliveredOn", "18-05-2026")).toMatchObject({ field: "deliveredOn", value: "2026-05-18" });
    expect(parseEdit("drums", "20 DRUMS")).toMatchObject({ field: "drums", value: 20 });
    expect(parseEdit("status", "Delivered")).toMatchObject({ field: "status", value: "delivered" });
    expect(parseEdit("transporter", " sgtc  kolkata ")).toMatchObject({ field: "transporterId", value: "SGTC KOLKATA" });
    expect(parseEdit("storeRemarks", "")).toMatchObject({ field: "storeRemarks", value: null });
  });
  it("refuses the DI, bad dates, two numbers and an empty status", () => {
    expect(parseEdit("diNo", "D126Y-1")).toHaveProperty("error");
    expect(parseEdit("deliveredOn", "soon")).toHaveProperty("error");
    expect(parseEdit("invoiceNo", "LP1-1 LP1-2")).toHaveProperty("error");
    expect(parseEdit("status", "")).toHaveProperty("error");
  });
});

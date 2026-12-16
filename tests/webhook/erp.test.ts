import { describe, expect, it } from "vitest";
import { parseErpEvent } from "../../lib/webhook/erp.ts";

const call = { "inspectionOfferNo": "O126Y-835", "contractNo": "S526Y-00025", "totalOfferQty": 1200 };

describe("ERP webhook events", () => {
  it("takes an inspection call with its offer no, payload as sent", () => {
    expect(parseErpEvent("inspection_call", call)).toEqual({ event: "inspection_call", ref: "O126Y-835", payload: call });
  });
  it("takes a report submission even without an offer no", () => {
    expect(parseErpEvent("inspection_report_submission", { x: 1 })).toMatchObject({ event: "inspection_report_submission", ref: null });
  });
  it("refuses an unknown event, a missing offer no and a non-object body", () => {
    expect(parseErpEvent("nope", call)).toHaveProperty("error");
    expect(parseErpEvent(null, call)).toHaveProperty("error");
    expect(parseErpEvent("inspection_call", { "inspectionOfferNo": " " })).toHaveProperty("error");
    expect(parseErpEvent("inspection_call", [call])).toHaveProperty("error");
  });
});

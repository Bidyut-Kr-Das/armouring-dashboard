
import { describe, expect, it } from "vitest";
import { isCostingField, isCostingFile, ownMayCall, ownMayOpen, ownNameOf } from "../../lib/access/own-dockets.ts";

// People kept to the dockets allocated to them (user, 17-Dec-26).
const PRITIKANA = { email: "LaserEntry.Eight@gmail.com" }, OTHER = { email: "someone@laserpowerinfra.com" };

describe("people kept to the dockets allocated to them", () => {
  it("knows them by their sign-in email", () => {
    expect(ownNameOf(PRITIKANA.email)).toBe("PRITIKANA");
    expect(ownNameOf(OTHER.email)).toBeNull();
    expect(ownNameOf(null)).toBeNull();
  });

  it("opens the Enquiry desk and its documents, nothing else", () => {
    for (const p of ["/enquiry", "/enquiry/enquiries", "/enquiry/docket/ENQ-1", "/api/enquiry/attachment", "/api/gtp/auto"]) expect(ownMayOpen(p)).toBe(true);
    for (const p of ["/quotation", "/enquiry/schedules", "/enquiry/edit/ENQ-1", "/marketing", "/flow/profit", "/api/enquiry/costing-compare", "/api/enquiry/cost-run", "/api/enquiry/price-move", "/api/costing-run/1/sheet"]) expect(ownMayOpen(p)).toBe(false);
    expect(ownMayCall("/api/tables/tq-enquiries")).toBe(true);
    expect(ownMayCall("/api/auth/session")).toBe(true);
    for (const p of ["/api/assistant", "/api/assistant/ai", "/api/mcp"]) expect(ownMayCall(p)).toBe(false);
  });

  it("tells costing files and fields from the rest", () => {
    for (const f of ["Costing_22_X.xlsx", "BOM 12.pdf", "rate sheet.xlsx"]) expect(isCostingFile(f)).toBe(true);
    for (const f of ["Spec.pdf", "Bombay tender.pdf", "GTP - ENQ-1.pdf"]) expect(isCostingFile(f)).toBe(false);
    for (const f of ["MFG%", "PROF%", "Intt %", "SPECIAL VALUE ADITION %", "Interest % (Marketing Team)", "ACTUAL LG %", "freight"]) expect(isCostingField(f)).toBe(true);
    for (const f of ["AI-generated CSD (status)", "Price Basis", "Enquiry Status (Acc Holder)", "QTY", "Quotation No. (Dipankar)"]) expect(isCostingField(f)).toBe(false);
  });
});

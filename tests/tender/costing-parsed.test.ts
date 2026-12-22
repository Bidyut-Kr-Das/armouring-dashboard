import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { callerAllowed, docketTokens, hasParsedCosting, mapParsedCosting, materialField, validSignature } from "../../lib/tender/costing-parsed.ts";

describe("mapParsedCosting", () => {
  it("maps price, materials and rows as laser-tender did", () => {
    const result = {
      price: " VARIABLE ",
      tables: [
        { materials: { Aluminium: "210.5", "Aluminium Alloy": 230, "Copper tape": "", "HT XLPE": "150", "PVC Type ST-2": "98", "Round wire": "60", Filler: "x" }, rows: [{ item_name: "3C x 300", quantity: 2.5, cva: "12%" }, { itemName: "1C x 630", quantity: "", cva: null }] },
        { materials: { "Galvanised steel strip": "70" }, rows: [{ item_name: "4C x 16", quantity: "1" }] },
      ],
    };
    expect(mapParsedCosting(result)).toEqual({
      priceBasis: "VARIABLE",
      aluminiumPrice: 210.5,
      aluminiumAlloyPrice: 230,
      htXlpePrice: 150,
      pvcTypeSt2Price: 98,
      galvanisedSteelFlatStripPrice: 70,
      proposedErpItemName: "3C x 300\n1C x 630\n4C x 16",
      proposedQty: "2.5\n1",
      cvaValue: "12%",
    });
    expect(mapParsedCosting(null)).toEqual({});
    expect(mapParsedCosting({ tables: "no" })).toEqual({});
  });
  it("material names", () => expect(["Al", "al. alloy", "LT-XLPE", "Semicon", "st 2 compound", "round wire", "steel"].map(materialField)).toEqual(["aluminiumPrice", "aluminiumAlloyPrice", "htXlpePrice", "extrudedSemiconductivePrice", "pvcTypeSt2Price", null, null]));
});

describe("caller", () => {
  const raw = JSON.stringify({ event: "file.parsed_success" });
  const sign = (s: string, ts: string) => `sha256=${createHmac("sha256", s).update(`${ts}.${raw}`).digest("hex")}`;
  it("takes our client id or a valid signature, nothing else", () => {
    const h = (o: Record<string, string>) => new Headers(o);
    expect(callerAllowed({ clientId: "abc" }, h({ "x-webhook-client-id": "abc" }), {}, raw)).toBe(true);
    expect(callerAllowed({ clientId: "abc" }, h({}), { data: { client_id: "abc" } }, raw)).toBe(true);
    expect(callerAllowed({ clientId: "abc" }, h({ "x-webhook-client-id": "abd" }), {}, raw)).toBe(false);
    expect(callerAllowed({ secret: "s" }, h({ "x-webhook-timestamp": "1", "x-webhook-signature": sign("s", "1") }), {}, raw)).toBe(true);
    expect(callerAllowed({ secret: "s" }, h({ "x-webhook-timestamp": "1", "x-webhook-signature": sign("t", "1") }), {}, raw)).toBe(false);
    expect(callerAllowed({}, h({ "x-webhook-client-id": "" }), {}, raw)).toBe(false); // nothing set: no one
    expect(validSignature("s", "x", sign("s", "x"), raw)).toBe(false);
  });
});

describe("helpers", () => {
  it("parsed already", () => {
    expect(hasParsedCosting({ cvaValue: " - ", proposedQty: null })).toBe(false);
    expect(hasParsedCosting({ cvaValue: null, proposedQty: "2" })).toBe(true);
  });
  it("docket tokens: 5 digits only", () => {
    expect(docketTokens("ENQ-12345")).toEqual(["12345"]);
    expect(docketTokens("12345")).toEqual(["12345"]);
    expect(docketTokens("ENQ-1234")).toEqual([]);
  });
});

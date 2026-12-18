import { expect, test } from "vitest";
import { deskSheet } from "../../lib/tender/sync/freshness";

test("deskSheet: only a page read from a Google Sheet has one", () => {
  expect(deskSheet("tq-sales-contract")).toBe("SC_MC_IC");
  expect(deskSheet("tq-rates")).toBe("CIRCULARS");
  expect(deskSheet("tq-items")).toBeUndefined(); // Smartsheet
  expect(deskSheet("tq-enquiries")).toBeUndefined();
  expect(deskSheet("tq-mail-documents")).toBeUndefined(); // a one-time seed
});

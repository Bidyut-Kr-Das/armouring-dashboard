import { expect, it } from "vitest";
import { costingPdfHtml } from "../../../lib/tender/costing/pdf-html";
import type { CostingRunView } from "../../../lib/tender/costing/run";

it("costing PDF page: prices, warnings and RM detail, a missing figure is a dash (never 0), text is escaped", () => {
  const html = costingPdfHtml({ id: "1", docket_no: "ENQ-1", revision: 2, status: "DRAFT", rm_rate_policy: "FIRM", rm_base_date: null, created_by: null, created_at: "2026-12-16 10:00",
    items: [{ it_code: "IT1", erp_item: "3C <X>", qty: "2", unit: "KM", price_ex_gst: "123456.5", gst: null, warnings: ["check drum"], rm: [{ rm_name: "XLPE", consumption: "12.3456", rate: "100", amount: null, consumption_source: "BOM" }] }] } as unknown as CostingRunView);
  for (const t of ["ENQ-1, Rev 2", "3C &lt;X&gt;", "<td>1,23,456.5</td><td>-</td>", "check drum", "<td>12.3456</td>"]) expect(html).toContain(t);
});

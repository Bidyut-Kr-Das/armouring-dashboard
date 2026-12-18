import { expect, it } from "vitest";
import { adminColumns, type Col } from "@/lib/tables/defs-tx-tenders";

const c = (key: string, label = key, o: Partial<Col> = {}): Col => ({ key, label, kind: "text", sql: `r."${key}"`, ...o });
const cols = [c("id", "id", { hidden: true }), c("referenceNo", "Reference"), c("app", "APP"), c("organization", "Organisation"), c("departmentName", "Department"), c("remarks", "Remarks"), c("dueIn", "Due", { hidden: true })];

it("follows the admin's order, names, hidden columns and merged columns; unlisted columns after", () => {
  const out = adminColumns(
    cols,
    [
      { columnName: "Organization@Department Name", displayName: null, visible: true },
      { columnName: "app", displayName: "app", visible: true },
      { columnName: "referenceNo", displayName: "Reference No", visible: true },
      { columnName: "remarks", displayName: null, visible: false },
      { columnName: "Quantity / Size", displayName: null, visible: true }, // no such field: skipped
    ],
    [{ label: "Organization@Department Name", fields: '["organization","departmentName"]' }],
    [{ dbField: "organization", displayName: "Organization" }],
  );
  expect(out.map((x) => [x.key, x.label, x.group ?? "", !!x.hidden])).toEqual([
    ["id", "id", "", true],
    ["organization", "Organization", "Organization@Department Name", false],
    ["departmentName", "Department", "Organization@Department Name", false],
    ["app", "APP", "", false], // a display name that only repeats the field keeps ours
    ["referenceNo", "Reference No", "", false],
    ["remarks", "Remarks", "", true],
    ["dueIn", "Due", "", true],
  ]);
});

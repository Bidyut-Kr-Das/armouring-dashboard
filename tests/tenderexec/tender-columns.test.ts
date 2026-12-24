import { expect, it } from "vitest";
import { adminColumns, TX_TENDERS_TABLES, type Col } from "@/lib/tables/defs-tx-tenders";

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
    ["app"], // Decide pins its decision after Reference
    ["dueIn"], // and hides what another page decides
  );
  expect(out.map((x) => [x.key, x.label, x.group ?? "", !!x.hidden])).toEqual([
    ["id", "id", "", true],
    ["organization", "Organization", "Organization@Department Name", false],
    ["departmentName", "Department", "Organization@Department Name", false],
    ["referenceNo", "Reference No", "", false],
    ["app", "APP", "", false], // pinned after Reference; a display name that only repeats the field keeps ours
    ["remarks", "Remarks", "", true],
    ["dueIn", "Due", "", true],
  ]);
});

it("pins tender no, type and deadline on every tender table, each out of its stack (user, 23-Dec-26)", () => {
  for (const def of Object.values(TX_TENDERS_TABLES)) {
    const frozen = def.columns.filter((x) => x.frozen);
    expect(frozen.map((x) => x.key).sort(), def.name).toEqual(["deadline", "referenceNo", "type"]);
    expect(frozen.filter((x) => x.group), def.name).toEqual([]);
    // what is left of a stack is still a stack: never a group of one
    const groups = def.columns.flatMap((x) => (x.group ? [x.group] : []));
    for (const g of new Set(groups)) expect(groups.filter((x) => x === g).length, `${def.name} ${g}`).toBeGreaterThan(1);
  }
});

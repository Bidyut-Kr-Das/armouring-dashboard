import { expect, it } from "vitest";
import { placeCostingRows } from "@/lib/tenderexec/costing-merge";

const row = (itemCode: string, cva = "12.00@1.00@0.50") => ({ itemCode, cva });

it("completes an item the item sync entered, and adds only the items that are not there", () => {
  const existing = [
    { id: 2, itemCode: "fa1100117 ", cva: null },
    { id: 1, itemCode: "FA0900111", cva: "" },
  ];
  const { fill, add } = placeCostingRows(existing, [row("FA1100117"), row("FA0900111"), row("FA1300015")]);
  expect(fill.map((f) => [f.id, f.row.itemCode])).toEqual([[2, "FA1100117"], [1, "FA0900111"]]);
  expect(add.map((r) => r.itemCode)).toEqual(["FA1300015"]);
});

it("uses each existing row once, oldest first, and never a row that already has a CVA", () => {
  const existing = [
    { id: 7, itemCode: "FA1", cva: null },
    { id: 5, itemCode: "FA1", cva: null },
    { id: 9, itemCode: "FA2", cva: "9.00@1.00@0.50" },
  ];
  const { fill, add } = placeCostingRows(existing, [row("FA1"), row("FA1"), row("FA1"), row("FA2")]);
  expect(fill.map((f) => f.id)).toEqual([5, 7]);
  expect(add.map((r) => r.itemCode)).toEqual(["FA1", "FA2"]);
});

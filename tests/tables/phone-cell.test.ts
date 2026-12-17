// A phone cell: every number dials by itself. Names and numbers are made up.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));
const { ServerDataTable } = await import("../../components/table/server-data-table.tsx");

const dials = (phone: string) => {
  const html = renderToStaticMarkup(
    createElement(ServerDataTable, {
      table: "t", machine: "FLOW", title: "T", columns: [{ key: "phone", label: "Phone number", kind: "text", format: "phone" }],
      defaultSort: null, defaultSize: 25, initial: { rows: [{ phone }], total: 1 },
    } as unknown as Parameters<typeof ServerDataTable>[0]),
  );
  return [...html.matchAll(/href="tel:([^"]*)"[^>]*>([^<]*)</g)].map((m) => [m[1], m[2]]);
};

it("a person a line: the name once, each of its numbers dials; plain numbers as before", () => {
  expect(dials("A 33 KV Site 2: +919000000001, +919000000005\nB Two: +919000000002")).toEqual([["+919000000001", "+919000000001"], ["+919000000005", "+919000000005"], ["+919000000002", "+919000000002"]]);
  expect(dials("90000 00003 / 90000-00004")).toEqual([["9000000003", "90000 00003"], ["9000000004", "90000-00004"]]);
});

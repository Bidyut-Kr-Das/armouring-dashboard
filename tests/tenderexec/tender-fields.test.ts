import { expect, it } from "vitest";
import { Prisma } from "@/lib/generated/prisma/client";
import { TENDER_FIELDS } from "@/lib/tender-desk/tender-fields";

it("lists every scalar column of tender_merged", () => {
  expect(TENDER_FIELDS.map(([n]) => n).sort()).toEqual(Object.keys(Prisma.TenderMergedScalarFieldEnum).sort());
});

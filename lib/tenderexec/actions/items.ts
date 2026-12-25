"use server";

import { requireReaderAction } from "@/lib/tenderexec/dal";
import { prisma } from "@/lib/tenderexec/prisma";

export async function getItems() {
  await requireReaderAction();
  return prisma.items.findMany({ orderBy: { itemcode: "asc" } });
}
"use server";

import { prisma } from "@/lib/tenderexec/prisma";

export async function getItems() {
  return prisma.items.findMany({ orderBy: { itemcode: "asc" } });
}
import "server-only";

import { prisma } from "@/lib/tenderexec/prisma";
import { requireUserAction } from "@/lib/tenderexec/dal";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Certificates a bid may use: not a duplicate, not marked Not Use. */
const USABLE = {
  duplicateOfId: null,
  OR: [{ useNotUse: null }, { useNotUse: { not: "NOT_USE" } }],
};

const one = async (query: Promise<{ n: bigint }[]>) =>
  Number((await query)[0]?.n ?? 0);

/**
 * Every figure on the Master data overview that the app's own tables can
 * answer. Validity exists only on type tests; the other document kinds have no
 * store yet, so nothing here speaks for them.
 */
export async function getMasterDataCounts() {
  await requireUserAction();
  const now = new Date();
  const in60 = new Date(now.getTime() + 60 * DAY_MS);

  const [
    typeTests,
    expired,
    expiring,
    certificates,
    certificatesRead,
    certificatesUnlinked,
    supplies,
    suppliesWithCertificate,
    purchaseOrders,
    itemsSupplied,
    itemsUntested,
  ] = await Promise.all([
    prisma.typeTest.count(),
    prisma.typeTest.count({ where: { expiredAt: { lt: now } } }),
    prisma.typeTest.count({ where: { expiredAt: { gte: now, lte: in60 } } }),
    prisma.performanceCertificate.count({ where: USABLE }),
    prisma.performanceCertificate.count({
      where: {
        ...USABLE,
        partyReferenceNo: { not: null },
        issueDate: { not: null },
      },
    }),
    prisma.performanceCertificate.count({
      where: { ...USABLE, supplyHistories: { none: {} } },
    }),
    prisma.supplyHistory.count(),
    prisma.supplyHistory.count({
      where: {
        OR: [
          { performanceCertificates: { some: {} } },
          {
            AND: [
              { certificateUrl: { not: null } },
              { certificateUrl: { not: "" } },
            ],
          },
        ],
      },
    }),
    one(prisma.$queryRaw`
      SELECT count(DISTINCT upper(btrim("partyRefNo"))) AS n
      FROM "SupplyHistory" WHERE btrim(coalesce("partyRefNo", '')) <> ''`),
    one(prisma.$queryRaw`
      SELECT count(DISTINCT "itemCode") AS n
      FROM "SupplyHistory" WHERE btrim(coalesce("itemCode", '')) <> ''`),
    one(prisma.$queryRaw`
      SELECT count(DISTINCT s."itemCode") AS n
      FROM "SupplyHistory" s
      WHERE btrim(coalesce(s."itemCode", '')) <> ''
        AND NOT EXISTS (SELECT 1 FROM "type_tests" t WHERE t."itemCode" = s."itemCode")`),
  ]);

  return {
    typeTests,
    expired,
    expiring,
    certificates,
    certificatesRead,
    certificatesUnlinked,
    supplies,
    suppliesWithoutCertificate: supplies - suppliesWithCertificate,
    purchaseOrders,
    itemsSupplied,
    itemsUntested,
  };
}

export type MasterDataCounts = Awaited<ReturnType<typeof getMasterDataCounts>>;

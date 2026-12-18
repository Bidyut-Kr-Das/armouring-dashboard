import { NextResponse } from "next/server";
import { requireWriterApi } from "@/lib/tenderexec/dal";
import { withLog } from "@/lib/tenderexec/activity-logger";
import { syncContractQuotationNumbers } from "@/lib/tenderexec/services/contractQuotationSyncService";

export const maxDuration = 300;

const syncQuotation = withLog(syncContractQuotationNumbers, (stats) => ({
  action: "UPDATE" as const,
  tableName: "SupplyHistory",
  details: `Synced quotation numbers from contract register: ${stats.updated} records updated (${stats.totalContracts} contracts, ${stats.notFound} not found, ${stats.errors.length} errors)`,
}));

// The source's POST /api/supply-history/sync-quotation: quotation numbers from the contract register onto supply rows.
export async function POST() {
  const denied = await requireWriterApi();
  if (denied) return denied;
  try {
    return NextResponse.json({ success: true, stats: await syncQuotation() });
  } catch (err) {
    return NextResponse.json({ success: false, error: (err as Error).message || "Failed to sync quotation numbers" }, { status: 500 });
  }
}

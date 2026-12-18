import { NextRequest, NextResponse } from "next/server";
import { syncContractAndTmFromContDump } from "@/lib/tenderexec/services/contDumpSyncService";
import { requireJobSecret } from "@/lib/tenderexec/dal";
import { withLog } from "@/lib/tenderexec/activity-logger";


async function runSyncContDump() {
  return syncContractAndTmFromContDump();
}

const syncContDumpWithLog = withLog(runSyncContDump, (stats) => ({
  action: "UPDATE" as const,
  tableName: "TenderMerged",
  details: `Synced from CONT DUMP: ${stats.updated} tenders updated (contract: ${stats.updatedContract}, tm: ${stats.updatedTm}) from ${stats.uniqueQuotations} quotations (${stats.notFound} not found, ${stats.skippedExisting} unchanged, ${stats.errors} errors)`,
}));

// A whole sync runs in one call (Ofelia waits up to 360 s): as long as Vercel allows.
export const maxDuration = 300;

export async function POST(req: NextRequest) {
  const forbidden = requireJobSecret(req);
  if (forbidden) return forbidden;

  try {
    const stats = await syncContDumpWithLog();
    return NextResponse.json({ success: true, stats });
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}

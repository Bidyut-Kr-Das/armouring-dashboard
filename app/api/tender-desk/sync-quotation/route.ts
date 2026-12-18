import { NextRequest, NextResponse } from "next/server";
import { syncQuotationByDocketFromSmartsheet } from "@/lib/tenderexec/services/quotationByDocketSyncService";
import { requireJobSecret } from "@/lib/tenderexec/dal";
import { withLog } from "@/lib/tenderexec/activity-logger";

const syncQuotationWithLog = withLog(
  syncQuotationByDocketFromSmartsheet,
  (stats, options) =>
    options?.dryRun
      ? null
      : {
          action: "UPDATE" as const,
          tableName: "TenderMerged",
          details: `Synced quotationNo from Smartsheet: ${stats.updated} updated (${stats.notFound} not found, ${stats.skippedExisting} already set, ${stats.errors} errors, ${stats.total} scanned)`,
        },
);

// A whole sync runs in one call (Ofelia waits up to 360 s): as long as Vercel allows.
export const maxDuration = 300;

export async function POST(req: NextRequest) {
  const forbidden = requireJobSecret(req);
  if (forbidden) return forbidden;

  try {
    const stats = await syncQuotationWithLog({
      dryRun: req.nextUrl.searchParams.get("dryRun") === "1",
    });
    return NextResponse.json({ success: true, stats });
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}

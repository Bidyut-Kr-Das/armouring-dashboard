import { NextRequest, NextResponse } from "next/server";
import { syncSheetToTenderMerged } from "@/lib/tenderexec/services/sheetToTenderMergedService";
import { requireJobSecret } from "@/lib/tenderexec/dal";
import { withLog } from "@/lib/tenderexec/activity-logger";

async function runSyncToMerged() {
  const result = await syncSheetToTenderMerged();
  return result;
}

const syncToMergedWithLog = withLog(
  runSyncToMerged,
  (result) => {
    const { summary } = result;
    return {
      action: "UPDATE",
      tableName: "TenderMerged",
      recordId: undefined,
      details: `Sheet-to-Merged sync: ${summary.created} costing attachments created, total ${summary.total}, errors ${summary.errors}`,
    };
  },
);

// A whole sync runs in one call (Ofelia waits up to 360 s): as long as Vercel allows.
export const maxDuration = 300;

export async function POST(req: NextRequest) {
  const forbidden = requireJobSecret(req);
  if (forbidden) return forbidden;

  try {
    const result = await syncToMergedWithLog();
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}

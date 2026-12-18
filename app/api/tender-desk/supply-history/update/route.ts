import { NextRequest, NextResponse } from "next/server";
import { requireWriterApi } from "@/lib/tenderexec/dal";
import { statusOf } from "@/lib/tenderexec/emd-edit";
import { updateSupplyHistory } from "@/lib/tenderexec/supply-edit";


// The source's POST|PATCH /api/supply-history/update: email (added addresses reach the party's other rows), contact no, item schedule.
export async function POST(req: NextRequest) {
  const denied = await requireWriterApi();
  if (denied) return denied;
  try {
    const { saleBillNumber, itemCode, field, value, id } = (await req.json()) ?? {};
    if (!field) return NextResponse.json({ success: false, error: "field required (email|contactNo|itemSchedule)" }, { status: 400 });
    const result = await updateSupplyHistory({ saleBillNumber, itemCode, field, value: value ?? null, id });
    return NextResponse.json({ success: true, data: result.updated, updatedEmails: result.updatedEmails, affectedCount: result.affectedCount });
  } catch (err) {
    return NextResponse.json({ success: false, error: (err as Error).message || "Failed to update" }, { status: statusOf(err) });
  }
}

export const PATCH = POST;

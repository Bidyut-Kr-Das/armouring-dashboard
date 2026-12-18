import { NextRequest, NextResponse } from "next/server";
import { requireWriterApi } from "@/lib/tenderexec/dal";
import { EMD_EDITABLE, statusOf, updateEmd, type EmdEditable } from "@/lib/tenderexec/emd-edit";


// The source's PATCH /api/emd/[id]: reason, contact email / no, status, remarks, TM no, docket no, BG no.
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireWriterApi();
  if (denied) return denied;
  try {
    const { id } = await params;
    const body = await req.json();
    const data: Partial<Record<EmdEditable, string | null>> = {};
    for (const f of EMD_EDITABLE) if (f in body) data[f] = body[f] as string | null;
    return NextResponse.json({ success: true, data: await updateEmd(id, data) });
  } catch (err) {
    return NextResponse.json({ success: false, error: (err as Error).message ?? "Failed to update" }, { status: statusOf(err) });
  }
}

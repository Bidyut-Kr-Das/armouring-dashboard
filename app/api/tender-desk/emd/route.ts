import { NextRequest, NextResponse, connection } from "next/server";
import { prisma } from "@/lib/tenderexec/prisma";


// The source's GET /api/emd: every EMD (or ?emdType=CASH|BG), newest first, with its live tenders. Read on /tender-desk (proxy.ts).
export async function GET(req: NextRequest) {
  await connection(); // never at build time
  try {
    const emdType = req.nextUrl.searchParams.get("emdType");
    const rows = await prisma.emdMerged.findMany({
      where: emdType === "CASH" || emdType === "BG" ? { emdType } : undefined,
      orderBy: { createdAt: "desc" },
      include: { tenderMergeds: { where: { deleteRequestedAt: null }, select: { id: true, docketNo: true } } },
    });
    return NextResponse.json({ success: true, data: rows });
  } catch (err) {
    const message = (err as Error).message;
    console.error("[API:GET /api/tender-desk/emd] failed:", message);
    return NextResponse.json({ success: false, error: message, data: [] }, { status: 500 });
  }
}

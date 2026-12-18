import { NextRequest, NextResponse, connection } from "next/server";
import { prisma } from "@/lib/tenderexec/prisma";
import { requireApiKey } from "@/lib/tenderexec/dal";


// GET /api/external/gtp?docket=ENQ-22389-25-26
// For the Laser GTP tool (AUTO GTP): the tenders of one docket with their document links. Read-only.
// Needs EXTERNAL_API_KEY, like /api/external. A docket can have more than one tender, so `tenders` is a list.
export async function GET(req: NextRequest) {
  await connection(); // never at build time
  const denied = await requireApiKey(req);
  if (denied) return denied;

  const docket = (req.nextUrl.searchParams.get("docket") ?? "").trim();
  if (!/^[A-Za-z0-9/_ -]{3,60}$/.test(docket)) {
    return NextResponse.json({ error: "Invalid docket" }, { status: 400 });
  }

  try {
    const tenders = await prisma.tenderMerged.findMany({
      where: { docketNo: docket, deleteRequestedAt: null },
      select: {
        referenceNo: true,
        docketNo: true,
        organization: true,
        tenderOpeningDate: true,
        bidOpeningDateTime: true,
        documentRequiredFromSeller: true,
        inspectionRequired: true,
        tenderFiles: { select: { name: true, extension: true, url: true, source: true, tags: true } },
      },
    });
    const files = tenders.flatMap((t) =>
      t.tenderFiles.map((f) => ({
        name: f.extension && !f.name.toLowerCase().endsWith(`.${f.extension.toLowerCase()}`) ? `${f.name}.${f.extension}` : f.name,
        url: f.url,
        tags: f.tags,
        source: f.source,
        referenceNo: t.referenceNo,
      })),
    );
    return NextResponse.json({
      docket,
      tenders: tenders.map(({ tenderFiles, ...tender }) => ({ ...tender, files: tenderFiles.length })),
      files,
    });
  } catch (err) {
    console.error("[ExternalGtp] lookup failed:", err);
    return NextResponse.json({ error: "Database lookup failed" }, { status: 500 });
  }
}

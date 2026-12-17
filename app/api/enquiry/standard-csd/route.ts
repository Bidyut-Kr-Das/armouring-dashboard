import { connection } from "next/server";
import { auth } from "@/auth";
import { htmlPdf } from "@/lib/cards/pdf";
import { csdPage, csdSpec, csdSvg } from "@/lib/tender/csd";
import { anyStandardCsd } from "@/lib/tender/standard";
import { correctTitleBlock } from "@/lib/tender/standard/corrected";

// GET /api/enquiry/standard-csd?code=<ERP code>: Laser's standard CSD of the item as a PDF, its title block corrected (user, 16-Dec-26).
// Where the uploaded file is of another item or lost, the app's own drawing from the ERP name: materials only, no dimensions.
export const maxDuration = 60;

export async function GET(request: Request) {
  await connection();
  if (!(await auth())?.user) return Response.json({ error: "Sign in first" }, { status: 401 });
  const csd = anyStandardCsd(new URL(request.url).searchParams.get("code") ?? "");
  if (!csd || csd.shown === "none") return Response.json({ error: "No standard CSD of this item" }, { status: 404 });
  const pdf = (bytes: Uint8Array) => new Response(new Uint8Array(bytes), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="CSD ${csd.code}.pdf"`, "Cache-Control": "private, max-age=3600" } });
  try {
    if (csd.shown === "drawn") {
      const { svg } = csdSvg(csdSpec(csd.name, {}), { docket: "", item: csd.name, code: csd.code, date: new Date().toISOString().slice(0, 10) }, "pictorial");
      return pdf(await htmlPdf(csdPage(svg, `CSD ${csd.code}`)));
    }
    const res = await fetch(csd.source, { signal: AbortSignal.timeout(30_000) });
    if (!res.ok) return Response.json({ error: `The CSD file could not be read (${res.status})` }, { status: 502 });
    return pdf(await correctTitleBlock(csd.code, new Uint8Array(await res.arrayBuffer())));
  } catch (e) {
    console.error("[Standard CSD]", csd.code, e);
    return Response.json({ error: "The CSD could not be opened. Try again." }, { status: 502 });
  }
}

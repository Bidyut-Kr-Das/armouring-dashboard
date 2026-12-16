import { auth } from "@/auth";
import { canRead } from "@/lib/access/pages";
import { closeDue } from "@/lib/freight/auction";
import { loadView, startView, transporterDetail } from "@/lib/freight/views";

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** What the side windows of /logistics/auction show: load?id=, start, transporter?id=. Readers of the Logistics pages. */
export async function GET(req: Request, { params }: { params: Promise<{ view: string }> }) {
  if (!canRead((await auth())?.user, "/logistics")) return json({ error: "Not authorized." }, 403);
  const { view } = await params;
  const id = Number(new URL(req.url).searchParams.get("id"));
  if (view !== "start" && (!Number.isInteger(id) || id < 1)) return json({ error: "Not found." }, 404);
  try {
    await closeDue();
    const data = view === "load" ? await loadView(id) : view === "start" ? await startView() : view === "transporter" ? await transporterDetail(id) : null;
    return data ? json(data) : json({ error: "Not found." }, 404);
  } catch (e) {
    console.error("[freight auction]", e);
    return json({ error: "Could not load." }, 500);
  }
}

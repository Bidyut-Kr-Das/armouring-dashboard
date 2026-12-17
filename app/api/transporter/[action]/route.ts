import { cookies } from "next/headers";
import { z } from "zod";
import { addTruck } from "@/lib/freight/allot";
import { closeDue, placeBid } from "@/lib/freight/auction";
import { FreightError } from "@/lib/freight/rules";
import { endSession, requestCode, SESSION_DAYS, TP_COOKIE, transporterByToken, transporterLogin } from "@/lib/freight/transporters";
import { transporterView } from "@/lib/freight/views";

// The transporters' own API (/transporter), outside the dashboard's sign-in: every call but code and login needs the
// transporter's session cookie, and gives or changes only that transporter's own bids and loads.
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const id = z.number().int().positive();

async function guarded(run: () => Promise<unknown>) {
  try {
    return json((await run()) ?? { ok: true });
  } catch (e) {
    if (e instanceof FreightError) return json({ error: e.message }, e.status);
    if (e instanceof z.ZodError) return json({ error: e.issues[0]?.message ?? "Check what you wrote." }, 400);
    console.error("[transporter]", e);
    return json({ error: "Could not finish. Try again." }, 500);
  }
}
async function me() {
  const tp = await transporterByToken((await cookies()).get(TP_COOKIE)?.value);
  if (!tp) throw new FreightError(401, "Sign in first.");
  return tp;
}

export async function GET(_req: Request, { params }: { params: Promise<{ action: string }> }) {
  const { action } = await params;
  return guarded(async () => {
    if (action !== "loads") throw new FreightError(404, "Not found.");
    const tp = await me();
    await closeDue();
    return transporterView(tp);
  });
}

export async function POST(req: Request, { params }: { params: Promise<{ action: string }> }) {
  const { action } = await params;
  return guarded(async () => {
    // JSON only: a form on another site cannot send it
    if (!req.headers.get("content-type")?.startsWith("application/json")) throw new FreightError(400, "Bad request.");
    const raw: unknown = await req.json().catch(() => ({}));
    const jar = await cookies();
    switch (action) {
      case "code": return void (await requestCode(z.object({ mobile: z.string().max(20) }).parse(raw).mobile));
      case "login": {
        const b = z.object({ mobile: z.string().max(20), code: z.string().max(10) }).parse(raw);
        const token = await transporterLogin(b.mobile, b.code);
        jar.set(TP_COOKIE, token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: SESSION_DAYS * 86400 });
        return;
      }
      case "logout": {
        const token = jar.get(TP_COOKIE)?.value;
        if (token) await endSession(token);
        jar.delete(TP_COOKIE);
        return;
      }
      case "bids": {
        // every load on the page in one go; each is answered on its own, so one refusal does not lose the others
        const tp = await me();
        const { bids } = z.object({ bids: z.array(z.object({
          auctionId: id, rate: z.number("Write the price.").int("Write the price in whole rupees.").min(100, "The price is too low.").max(10_000_000, "The price is too high."),
          trucks: z.number("Write the quantity.").int().min(1, "Write the quantity.").max(99), remark: z.string().trim().max(300, "The remark is too long."),
        })).min(1, "Write at least one price.").max(50) }).parse(raw);
        const results: { auctionId: number; error: string }[] = [];
        for (const b of bids)
          try {
            await placeBid({ ...b, transporterId: tp.transporterId, contactId: tp.contactId });
            results.push({ auctionId: b.auctionId, error: "" });
          } catch (e) {
            if (!(e instanceof FreightError)) console.error("[transporter]", e);
            results.push({ auctionId: b.auctionId, error: e instanceof FreightError ? e.message : "Could not save. Try again." });
          }
        return { results };
      }
      case "truck": {
        const tp = await me();
        const b = z.object({ allotmentId: id, truckNo: z.string().max(20), driverMobile: z.string().max(20) }).parse(raw);
        return void (await addTruck({ ...b, transporterId: tp.transporterId }, tp.transporter));
      }
      default: throw new FreightError(404, "Not found.");
    }
  });
}

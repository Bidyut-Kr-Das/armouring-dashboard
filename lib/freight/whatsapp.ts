// WhatsApp to transporters, through the app's own route (lib/tender/notify.ts). Closed until FREIGHT_WHATSAPP is set:
// a comma list of mobile numbers = test mode, only those get messages; "all" = every transporter. Until then staff send the
// link themselves from the load's window.
import { randomUUID } from "node:crypto";
import { withNotifier } from "../tender/notify.ts";
import { cleanMobile } from "./rules.ts";

export interface Message { mobile: string; text: string }

const setting = () => (process.env.FREIGHT_WHATSAPP ?? "").trim();
export const whatsappLive = () => setting().toLowerCase() === "all";
export const maySend = (mobile: string) => whatsappLive() || setting().split(",").some((n) => cleanMobile(n) === mobile);

export const bidLink = () => `${(process.env.FREIGHT_APP_URL || "https://armouring-dashboard-v1.vercel.app").replace(/\/$/, "")}/transporter`;

/**
 * Sends what may be sent and returns how many the queue took. Never throws: an auction does not wait for WhatsApp.
 * `secret`: kept out of the WhatsApp log (login codes).
 */
export async function sendMessages(messages: Message[], secret = false): Promise<number> {
  const list = messages.filter((m) => maySend(m.mobile));
  if (!list.length) return 0;
  let sent = 0;
  try {
    await withNotifier(
      async (publish) => {
        for (const m of list)
          if (await publish({ id: randomUUID(), version: 1, notification_platform: "whatsapp", type: "whatsapp_text", recipient: { to: `91${m.mobile}` }, text: m.text })) sent++;
      },
      { log: !secret },
    );
  } catch (e) {
    console.error("[freight whatsapp]", e instanceof Error ? e.message : e);
  }
  return sent;
}

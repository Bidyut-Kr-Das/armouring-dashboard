// Sending an escalation message (see ./notify.ts): the switch as saved, and one notice to a person of the matrix by
// mail (the app's n8n mail webhook) and WhatsApp (the notification service's RabbitMQ queue). Server only.
import { notifyOf, saidOf, type Notice, type Notify, NOTIFY_SETTING, type Sent } from "./notify.ts";

/** The site's address, for links in messages. */
export const siteUrl = () => (process.env.AUTH_URL ? new URL(process.env.AUTH_URL).origin : "https://armouring-dashboard-v1.vercel.app");

export async function loadNotify(): Promise<Notify> {
  const { dbFor } = await import("../db.ts");
  return notifyOf((await dbFor("kgp").setting.findUnique({ where: { key: NOTIFY_SETTING } }))?.value);
}

/**
 * Sends one notice to a person of the matrix (their linked user's mail and mobile), as the switch allows. `cc`: a mail
 * address copied on the mail (not in test). Never throws: an escalation is recorded whether or not its message went;
 * what happened comes back in words.
 */
export async function notifyPerson(person: { to: string; userId: string | null }, n: Notice, cc = ""): Promise<Sent> {
  const { dbFor } = await import("../db.ts");
  const db = dbFor("kgp");
  const s = await loadNotify();
  if (s.mode === "off") return { sent: [], said: "Not sent: sending is switched off" };
  const test = s.mode === "test";
  const userId = test ? s.testUserId : person.userId;
  if (!userId) return { sent: [], said: test ? "Not sent: no test user is chosen" : `Not sent: ${person.to} is not linked to a user` };
  const u = await db.user.findUnique({ where: { id: userId }, select: { name: true, email: true, mobile: true } });
  if (!u) return { sent: [], said: "Not sent: the linked user is no longer there" };
  const note = test ? `(Test: this message is for ${person.to}.)\n\n` : "";
  const sent: Sent["sent"] = [];
  const failed: string[] = [];
  try {
    const { sendMail } = await import("../tender/price-move.ts");
    await sendMail({ to: u.email, cc: test ? "" : cc, subject: `${test ? "[Test] " : ""}${n.subject}`, body: note + n.body, ref: test ? `test-${n.ref}-${Date.now()}` : n.ref });
    sent.push("mail");
  } catch (e) {
    console.error("[escalation mail]", e instanceof Error ? e.message : e);
    failed.push("mail (the mail service did not take it)");
  }
  if (!u.mobile) failed.push("WhatsApp (no mobile number on the user)");
  else
    try {
      const { withNotifier } = await import("../tender/notify.ts");
      const ok = await withNotifier((publish) => publish({ id: crypto.randomUUID(), version: 1, notification_platform: "whatsapp", type: "whatsapp_text", sender: "reminder_engine", recipient: { to: `91${u.mobile}` }, text: note + n.text }));
      if (ok) sent.push("WhatsApp");
      else failed.push("WhatsApp (the queue did not take it)");
    } catch (e) {
      console.error("[escalation whatsapp]", e instanceof Error ? e.message : e);
      failed.push("WhatsApp (could not be reached)");
    }
  return { sent, said: saidOf(sent, failed, test ? (u.name ?? u.email) : null) };
}

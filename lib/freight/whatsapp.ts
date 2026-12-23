// WhatsApp to transporters, through the app's own route (lib/tender/notify.ts), behind a switch the admin and the developers
// set on /logistics/auction (user, 17-Dec-26): off = nothing is sent, test = only the test number, on = every transporter.
import { randomUUID } from "node:crypto";
import { db } from "../db.ts";
import { FULL_ACCESS } from "../access/roles.ts";
import { withNotifier } from "../tender/notify.ts";
import { audit } from "./core.ts";
import { cleanMobile, FreightError } from "./rules.ts";

/** `mail`: the same news by email too, to the email saved on the contact with this mobile (user, 23-Dec-26). */
export interface Message { mobile: string; text: string; mail?: { subject: string; body: string } }
export const MODES = ["off", "test", "on"] as const;
export interface WhatsApp { mode: (typeof MODES)[number]; test: string }

const KEY = "freight_whatsapp";
export const TEST_TRANSPORTER = "TEST TRANSPORTER";
export const bidLink = () => `${(process.env.FREIGHT_APP_URL || "https://armouring-dashboard-v1.vercel.app").replace(/\/$/, "")}/transporter`;

/** The switch as saved; never saved or unreadable = off. */
export async function whatsapp(): Promise<WhatsApp> {
  try {
    const v = JSON.parse((await db.appSetting.findUnique({ where: { key: KEY } }))?.value ?? "{}") as Partial<WhatsApp>;
    return { mode: MODES.find((m) => m === v.mode) ?? "off", test: cleanMobile(v.test ?? "") ?? "" };
  } catch (e) {
    console.error("[freight whatsapp]", e);
    return { mode: "off", test: "" };
  }
}
export const allowed = (w: WhatsApp, mobile: string) => w.mode === "on" || (w.mode === "test" && w.test !== "" && w.test === mobile);

/** Saves the switch. The test number gets a transporter of its own, so it can sign in on /transporter and give rates. */
export async function saveWhatsapp(input: { mode: WhatsApp["mode"]; test: string }, actor: string) {
  const test = cleanMobile(input.test) ?? "";
  if (input.test.trim() && !test) throw new FreightError(400, "Write the test number in 10 digits.");
  if (input.mode === "test" && !test) throw new FreightError(400, "Write the test number first.");
  await db.$transaction(async (tx) => {
    if (test) {
      const owner = await tx.fdContact.findUnique({ where: { mobile: test }, include: { transporter: true } });
      if (owner?.active && owner.transporter.name !== TEST_TRANSPORTER) throw new FreightError(409, `${test} belongs to ${owner.transporter.name}. Use a number that is not a transporter's.`);
      const t = await tx.fdTransporter.upsert({ where: { name: TEST_TRANSPORTER }, create: { name: TEST_TRANSPORTER, remarks: "Our own number, for testing" }, update: { active: true } });
      const old = { transporterId: t.id, mobile: { not: test } };
      await tx.fdSession.deleteMany({ where: { contact: old } });
      await tx.fdContact.updateMany({ where: old, data: { active: false } });
      await tx.fdContact.upsert({ where: { mobile: test }, create: { mobile: test, name: "Test", transporterId: t.id }, update: { active: true, transporterId: t.id } });
    }
    const value = JSON.stringify({ mode: input.mode, test });
    await tx.appSetting.upsert({ where: { key: KEY }, create: { key: KEY, value }, update: { value } });
    await audit(tx, actor, "WHATSAPP_SWITCH", "", `${input.mode}${test ? `, test number ${test}` : ""}`);
  });
}

/**
 * Sends what the switch lets through. Never throws: an auction does not wait for WhatsApp; what could not be sent is written in
 * the History tab. `secret`: the text is kept out of the WhatsApp log (login codes).
 */
export async function sendMessages(messages: Message[], secret = false): Promise<{ sent: number; error: string; mailed: number }> {
  const w = messages.length ? await whatsapp() : null;
  const list = w ? messages.filter((m) => allowed(w, m.mobile)) : [];
  if (!list.length) return { sent: 0, error: "", mailed: 0 };
  const mailed = await sendMails(list);
  let sent = 0, error = "";
  try {
    await withNotifier(
      async (publish) => {
        for (const m of list)
          if (await publish({ id: randomUUID(), version: 1, notification_platform: "whatsapp", type: "whatsapp_text", sender: "reminder_engine", recipient: { to: `91${m.mobile}` }, text: m.text })) sent++;
      },
      { log: !secret },
    );
  } catch (e) {
    console.error("[freight whatsapp]", e instanceof Error ? e.message : e);
    error = "WhatsApp could not be reached";
  }
  if (sent < list.length) {
    error ||= "WhatsApp did not take every message";
    await audit(db, "system", "WHATSAPP_FAILED", "", `${error}: ${sent} of ${list.length} sent`).catch(() => {});
  }
  return { sent, error, mailed };
}

/**
 * The emails of the messages that carry one: to the email saved on each contact (Transporters tab), through the app's mail route
 * (lib/tender/price-move.ts sendMail). The same switch as WhatsApp lets them through. Never throws; a failure is in the History tab.
 */
async function sendMails(list: Message[]): Promise<number> {
  const withMail = list.filter((m) => m.mail);
  if (!withMail.length) return 0;
  let mailed = 0, failed = 0;
  try {
    const contacts = await db.fdContact.findMany({ where: { mobile: { in: withMail.map((m) => m.mobile) }, active: true, email: { not: "" } }, select: { mobile: true, email: true } });
    const emailOf = new Map(contacts.map((c) => [c.mobile, c.email]));
    const { sendMail } = await import("../tender/price-move.ts");
    for (const m of withMail) {
      const to = emailOf.get(m.mobile);
      if (!to) continue;
      try {
        await sendMail({ to, cc: "", subject: m.mail!.subject, body: m.mail!.body, ref: `freight-${randomUUID()}` });
        mailed++;
      } catch (e) {
        failed++;
        console.error("[freight mail]", e instanceof Error ? e.message : e);
      }
    }
  } catch (e) {
    failed++;
    console.error("[freight mail]", e instanceof Error ? e.message : e);
  }
  if (failed) await audit(db, "system", "EMAIL_FAILED", "", `${failed} email${failed > 1 ? "s" : ""} could not be sent, ${mailed} sent`).catch(() => {});
  return mailed;
}

/** WhatsApp text as a plain email body: no *bold* marks. */
export const plain = (text: string) => text.replace(/\*/g, "");

/** One message to the test number, as an invitation looks. */
export async function sendTest(actor: string) {
  const w = await whatsapp();
  if (w.mode === "off") throw new FreightError(409, "WhatsApp is off. Choose Test number only or On, and save.");
  if (!w.test) throw new FreightError(400, "Write the test number first.");
  const { sent, error } = await sendMessages([{ mobile: w.test, text: `*Laser Group Freight Auction*\nThis is a test message. Transporters give their rate here: ${bidLink()}` }]);
  if (!sent) throw new FreightError(502, `${error || "The message was not sent"}. Nothing went out.`);
  await audit(db, actor, "WHATSAPP_TEST", "", w.test);
  return w.test;
}

/** One test email to any address, through the same mail route as the transporters' emails. Not behind the switch. */
export async function sendTestEmail(to: string, actor: string) {
  const address = to.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) throw new FreightError(400, "Write a correct email address.");
  const { smtpConfig } = await import("../mail/smtp.ts");
  const { n8nMail, sendMail } = await import("../tender/price-move.ts");
  const via = !n8nMail() && smtpConfig().on ? "SMTP" : "n8n"; // as sendMail chooses
  try {
    await sendMail({ to: address, cc: "", subject: "Laser Group Freight Auction - test email", ref: `freight-test-${randomUUID()}`,
      body: `This is a test email from the Laser Group Freight Auction (sent through ${via}).\n\nTransporters give their rate here: ${bidLink()}\n\nRegards,\nLogistics, Laser Group` });
  } catch (e) {
    console.error("[freight test mail]", e);
    throw new FreightError(502, `The test email was not sent (${via}): ${e instanceof Error ? e.message.slice(0, 200) : "unknown error"}`);
  }
  await audit(db, actor, "EMAIL_TEST", "", `${address} via ${via}`);
  return { to: address, via };
}

/**
 * Who may set the switch: the admin and the developers, and the freight auction's own admins (user, 21-Dec-26), whose user
 * ids are kept in app_setting `freight_admins` (a JSON list), not in the code.
 */
export async function mayRunSwitch(user: { id?: string; role?: string | null } | null | undefined) {
  if (!user) return false;
  if (FULL_ACCESS.includes(user.role ?? "")) return true;
  if (!user.id) return false;
  try {
    const ids = JSON.parse((await db.appSetting.findUnique({ where: { key: "freight_admins" } }))?.value ?? "[]");
    return Array.isArray(ids) && ids.includes(user.id);
  } catch {
    return false;
  }
}

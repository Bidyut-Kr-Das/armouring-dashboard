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
/** One test number, with a name and an on/off of its own (user, 24-Dec-26): off = it gets nothing and is not in test auctions. */
export interface TestNo { mobile: string; name: string; on: boolean }
/** `list`: every test number as saved; `tests`: the mobiles of the ones that are on. */
export interface WhatsApp { mode: (typeof MODES)[number]; list: TestNo[]; tests: string[] }

const KEY = "freight_whatsapp";
export const TEST_TRANSPORTER = "TEST TRANSPORTER";
export const bidLink = () => `${(process.env.FREIGHT_APP_URL || "https://armouring-dashboard-v1.vercel.app").replace(/\/$/, "")}/transporter`;

/** The switch as saved; never saved or unreadable = off. A switch saved before the list (one `test` number) reads as a list of one. */
export async function whatsapp(): Promise<WhatsApp> {
  try {
    const v = JSON.parse((await db.appSetting.findUnique({ where: { key: KEY } }))?.value ?? "{}") as { mode?: string; test?: string; list?: Partial<TestNo>[] };
    const raw: Partial<TestNo>[] = Array.isArray(v.list) ? v.list : v.test ? [{ mobile: v.test, name: "Test", on: true }] : [];
    const list: TestNo[] = [];
    for (const t of raw) {
      const mobile = cleanMobile(String(t.mobile ?? ""));
      if (mobile && !list.some((x) => x.mobile === mobile)) list.push({ mobile, name: String(t.name ?? "").trim(), on: t.on !== false });
    }
    return { mode: MODES.find((m) => m === v.mode) ?? "off", list, tests: list.filter((t) => t.on).map((t) => t.mobile) };
  } catch (e) {
    console.error("[freight whatsapp]", e);
    return { mode: "off", list: [], tests: [] };
  }
}
export const allowed = (w: WhatsApp, mobile: string) => w.mode === "on" || (w.mode === "test" && w.tests.includes(mobile));

/**
 * Which transporters take part. Test mode: TEST TRANSPORTER and every transporter with a test number (our own people added as
 * transporters, user 24-Dec-26). Otherwise: never those, so a real auction does not invite our own numbers.
 */
export function transporterScope(w: WhatsApp) {
  const ours = { contacts: { some: { active: true, mobile: { in: w.tests } } } };
  return w.mode === "test" ? { OR: [{ name: TEST_TRANSPORTER }, ours] } : { name: { not: TEST_TRANSPORTER }, NOT: ours };
}

/**
 * Saves the switch and its test numbers. A test number that is already a transporter's (our own people added as transporters)
 * stays with it, and that transporter becomes a test one; any other test number that is on gets TEST TRANSPORTER, so it can sign
 * in on /transporter and give rates.
 */
export async function saveWhatsapp(input: { mode: WhatsApp["mode"]; list: TestNo[] }, actor: string) {
  const list: TestNo[] = [];
  for (const t of input.list) {
    if (!t.mobile.trim()) continue;
    const mobile = cleanMobile(t.mobile);
    if (!mobile) throw new FreightError(400, `Write the test number in 10 digits: ${t.mobile}`);
    if (list.some((x) => x.mobile === mobile)) throw new FreightError(400, `${mobile} is in the list twice.`);
    list.push({ mobile, name: t.name.trim(), on: t.on });
  }
  const tests = list.filter((t) => t.on).map((t) => t.mobile);
  if (input.mode === "test" && !tests.length) throw new FreightError(400, "Add a test number and keep it on first.");
  await db.$transaction(async (tx) => {
    const owners = await tx.fdContact.findMany({ where: { mobile: { in: tests }, active: true }, include: { transporter: true } });
    const own = new Set(owners.filter((o) => o.transporter.name !== TEST_TRANSPORTER).map((o) => o.mobile));
    const loose = tests.filter((m) => !own.has(m));
    const t = await tx.fdTransporter.upsert({ where: { name: TEST_TRANSPORTER }, create: { name: TEST_TRANSPORTER, remarks: "Our own number, for testing" }, update: { active: true } });
    const old = { transporterId: t.id, mobile: { notIn: loose } };
    await tx.fdSession.deleteMany({ where: { contact: old } });
    await tx.fdContact.updateMany({ where: old, data: { active: false } });
    for (const m of loose) {
      const name = list.find((x) => x.mobile === m)?.name || "Test";
      await tx.fdContact.upsert({ where: { mobile: m }, create: { mobile: m, name, transporterId: t.id }, update: { active: true, transporterId: t.id } });
    }
    const value = JSON.stringify({ mode: input.mode, test: tests[0] ?? "", list }); // `test`: the first number that is on, for an older reader
    await tx.appSetting.upsert({ where: { key: KEY }, create: { key: KEY, value }, update: { value } });
    await audit(tx, actor, "WHATSAPP_SWITCH", "", `${input.mode}${list.length ? `, test numbers ${list.map((x) => `${x.mobile}${x.name ? ` (${x.name})` : ""}${x.on ? "" : " off"}`).join(", ")}` : ""}`);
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

/** One message to each test number, as an invitation looks. */
export async function sendTest(actor: string) {
  const w = await whatsapp();
  if (w.mode === "off") throw new FreightError(409, "WhatsApp is off. Choose Test number only or On, and save.");
  if (!w.tests.length) throw new FreightError(400, "Add a test number and keep it on first.");
  const text = `*Laser Group Freight Auction*\nThis is a test message. Transporters give their rate here: ${bidLink()}`;
  const { sent, error } = await sendMessages(w.tests.map((mobile) => ({ mobile, text })));
  if (!sent) throw new FreightError(502, `${error || "The message was not sent"}. Nothing went out.`);
  await audit(db, actor, "WHATSAPP_TEST", "", w.tests.join(", "));
  return w.tests.join(", ");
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

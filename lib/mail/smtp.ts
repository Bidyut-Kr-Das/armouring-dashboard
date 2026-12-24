// Mail sent by the app itself over SMTP (Gmail app password), without n8n (user, 23-Dec-26).
// Settings (server env): SMTP_USER and SMTP_PASS turn it on; SMTP_HOST (default smtp.gmail.com), SMTP_PORT (default 465),
// SMTP_FROM (default SMTP_USER) and SMTP_FROM_NAME (default "Laser Group") are optional.
// While SMTP_USER / SMTP_PASS are not set, lib/tender/price-move.ts sendMail still goes through n8n as before.
import nodemailer, { type Transporter } from "nodemailer";

export interface SmtpMail { to: string; cc?: string; subject: string; body: string }

export function smtpConfig() {
  const user = process.env.SMTP_USER?.trim() ?? "", pass = process.env.SMTP_PASS?.replace(/\s+/g, "") ?? ""; // Google shows the app password in groups of 4
  const port = Number(process.env.SMTP_PORT) || 465;
  return {
    on: Boolean(user && pass), user, pass, port,
    host: process.env.SMTP_HOST?.trim() || "smtp.gmail.com",
    from: process.env.SMTP_FROM?.trim() || user,
    fromName: process.env.SMTP_FROM_NAME?.trim() || "Laser Group",
  };
}

let cached: { key: string; t: Transporter } | null = null;
function transport() {
  const c = smtpConfig();
  if (!c.on) throw new Error("SMTP_USER / SMTP_PASS are not set");
  const key = `${c.host}:${c.port}:${c.user}:${c.pass}`;
  if (cached?.key !== key)
    cached = { key, t: nodemailer.createTransport({ host: c.host, port: c.port, secure: c.port === 465, auth: { user: c.user, pass: c.pass }, connectionTimeout: 15_000, greetingTimeout: 15_000, socketTimeout: 30_000 }) };
  return { t: cached.t, c };
}

/** Sends one plain-text mail; returns its Message-ID. Throws when the mail server refuses it. */
export async function sendSmtp(m: SmtpMail): Promise<string> {
  const { t, c } = transport();
  const info = await t.sendMail({ from: { name: c.fromName, address: c.from }, to: m.to, cc: m.cc || undefined, subject: m.subject, text: m.body });
  if (!info.accepted?.length) throw new Error(`The mail server took no recipient: ${[...(info.rejected ?? [])].join(", ")}`);
  return info.messageId ?? "";
}

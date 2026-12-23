import { afterEach, expect, test } from "vitest";
import { smtpConfig } from "../../lib/mail/smtp.ts";

const KEYS = ["SMTP_USER", "SMTP_PASS", "SMTP_HOST", "SMTP_PORT", "SMTP_FROM", "SMTP_FROM_NAME"] as const;
const saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));
afterEach(() => { for (const k of KEYS) if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; });

test("SMTP is on only with a user and an app password; Gmail defaults; the app password's spaces are dropped", () => {
  for (const k of KEYS) delete process.env[k];
  expect(smtpConfig().on).toBe(false);
  process.env.SMTP_USER = "logistics@example.com";
  expect(smtpConfig().on).toBe(false);
  process.env.SMTP_PASS = "abcd efgh ijkl mnop";
  expect(smtpConfig()).toMatchObject({ on: true, host: "smtp.gmail.com", port: 465, pass: "abcdefghijklmnop", from: "logistics@example.com", fromName: "Laser Group" });
  process.env.SMTP_PORT = "587"; process.env.SMTP_FROM = "noreply@example.com";
  expect(smtpConfig()).toMatchObject({ port: 587, from: "noreply@example.com" });
});

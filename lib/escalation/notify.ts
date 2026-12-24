// Escalation messages (user, 22/23-Dec-26): a person of the escalation matrix is told by mail (the app's n8n mail
// webhook) and by WhatsApp (the notification service's RabbitMQ queue), at the mail address and the mobile number of the
// user they are linked to. Behind a switch kept on Masters > Escalation matrix by the admin and the developers:
// off = nothing is sent, test = every message goes to the chosen test user instead, on = to the linked users.
// A section builds its own Notice (lib/drum-purchase/po-notify.ts) and sends it with notifyPerson (./send.ts).
// This file is pure (pages and their client parts read the switch's words from it); the sending is in ./send.ts.

export const NOTIFY_SETTING = "escalation_notify";
export const NOTIFY_MODES = ["off", "test", "on"] as const;
export type NotifyMode = (typeof NOTIFY_MODES)[number];
export type Notify = { mode: NotifyMode; testUserId: string | null };
export const MODE_LABEL: Record<NotifyMode, string> = { off: "Off", test: "Test", on: "On" };

/** The switch as saved; never saved or unreadable = off. */
export function notifyOf(stored: unknown): Notify {
  const v = (stored ?? {}) as Partial<Notify>;
  return { mode: NOTIFY_MODES.find((m) => m === v.mode) ?? "off", testUserId: typeof v.testUserId === "string" && v.testUserId ? v.testUserId : null };
}

/** One message in its two forms: `subject` and `body` for the mail, `text` for WhatsApp; `ref` names it for the mail log. */
export type Notice = { subject: string; body: string; text: string; ref: string };
export type Sent = { sent: ("mail" | "WhatsApp")[]; said: string };

/** What was sent, in words, for the page and the log. Pure. */
export function saidOf(sent: string[], failed: string[], test: string | null): string {
  const line = `${test ? `Test to ${test}: ` : ""}${sent.length ? `${sent.join(" and ")} sent` : "nothing sent"}${failed.length ? `; not sent: ${failed.join(", ")}` : ""}`;
  return line.charAt(0).toUpperCase() + line.slice(1);
}

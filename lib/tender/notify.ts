// The WhatsApp route (user, 15-Dec-26): the notification-service on the office network reads queue "notifications". Published
// straight to it (default exchange, routing key = queue name). The queue belongs to that service, so it is only checked here,
// never created. Format (user, 18-Dec-26): every message carries sender "reminder_engine", the WhatsApp number it goes out from
// (+91 70442 33151); Puja, who is told of what is not answered, is +91 88200 44755 (followup.ts escalateTo). One connection per run (a job, not a page), each message confirmed before it closes and kept in the WhatsApp log.
import amqp from "amqplib";
import { db } from "../db.ts";
import type { WhatsAppNotification } from "./allocation-reminder.ts";
import { escalateTo } from "./followup.ts";
import { prismaDb } from "./sql.ts";
import { logSent } from "./whatsapp-log.ts";

const QUEUE = "notifications";

/** `log: false`: the text is not kept in the WhatsApp log (freight login codes). */
export async function withNotifier<T>(fn: (publish: (payload: WhatsAppNotification) => Promise<boolean>) => Promise<T>, { log = true }: { log?: boolean } = {}): Promise<T> {
  const url = process.env.RABBITMQ_URL;
  if (!url) throw new Error("RABBITMQ_URL is not set: WhatsApp messages cannot be sent");
  const conn = await amqp.connect(url, { timeout: 8000 });
  try {
    const ch = await conn.createConfirmChannel();
    await ch.checkQueue(QUEUE);
    return await fn(
      async (payload) => {
        const ok = await new Promise<boolean>((resolve) => ch.sendToQueue(QUEUE, Buffer.from(JSON.stringify(payload), "utf8"), { persistent: true, contentType: "application/json" }, (err) => resolve(!err)));
        if (log) await logSent(prismaDb(db), payload, ok, escalateTo());
        return ok;
      },
    );
  } finally {
    await conn.close().catch(() => {});
  }
}

/**
 * Evolution's queue of messages reminder-bot received (its RabbitMQ events, switched on for that instance only: notification-
 * service docker-compose). Each message is handed to `each` and acked once handled; one that throws is put back and the read
 * stops, so a reply is never lost. The queue is Evolution's: checked, never created. Returns how many were handled.
 */
export const REPLY_QUEUE = () => process.env.FOLLOWUP_REPLY_QUEUE?.trim() || "reminder-bot.messages.upsert";

export const readReplyQueue = (each: (body: unknown) => Promise<void>, max = 1000): Promise<number> => readQueue(REPLY_QUEUE(), each, max);

/** The queue of Puja's own WhatsApp number in Evolution (user, 21-Dec-26): every one-to-one message others send her. Unset = not read. */
export const PERSONAL_QUEUE = () => process.env.PERSONAL_REPLY_QUEUE?.trim() || "";
export const readPersonalQueue = (each: (body: unknown) => Promise<void>, max = 1000): Promise<number> => (PERSONAL_QUEUE() ? readQueue(PERSONAL_QUEUE(), each, max) : Promise.resolve(0));

async function readQueue(queue: string, each: (body: unknown) => Promise<void>, max: number): Promise<number> {
  const url = process.env.RABBITMQ_URL;
  if (!url) throw new Error("RABBITMQ_URL is not set: WhatsApp replies cannot be read");
  const conn = await amqp.connect(url, { timeout: 8000 });
  try {
    const ch = await conn.createChannel();
    await ch.checkQueue(queue);
    let n = 0;
    for (let msg; n < max && (msg = await ch.get(queue)); n++) {
      let body: unknown = null;
      try {
        body = JSON.parse(msg.content.toString("utf8"));
      } catch {} // not JSON: nothing to read, dropped
      try {
        await each(body);
        ch.ack(msg);
      } catch (e) {
        ch.nack(msg, false, true);
        throw e;
      }
    }
    return n;
  } finally {
    await conn.close().catch(() => {});
  }
}

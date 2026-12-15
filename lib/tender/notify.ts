// The WhatsApp route (user, 15-Dec-26): the notification-service on the office network reads queue "notifications". Published
// straight to it (default exchange, routing key = queue name). The queue belongs to that service, so it is only checked here,
// never created. One connection per run (a job, not a page), each message confirmed before it closes.
import amqp from "amqplib";
import type { WhatsAppNotification } from "./allocation-reminder.ts";

const QUEUE = "notifications";

export async function withNotifier<T>(fn: (publish: (payload: WhatsAppNotification) => Promise<boolean>) => Promise<T>): Promise<T> {
  const url = process.env.RABBITMQ_URL;
  if (!url) throw new Error("RABBITMQ_URL is not set: WhatsApp messages cannot be sent");
  const conn = await amqp.connect(url, { timeout: 8000 });
  try {
    const ch = await conn.createConfirmChannel();
    await ch.checkQueue(QUEUE);
    return await fn(
      (payload) =>
        new Promise((resolve) => ch.sendToQueue(QUEUE, Buffer.from(JSON.stringify(payload), "utf8"), { persistent: true, contentType: "application/json" }, (err) => resolve(!err))),
    );
  } finally {
    await conn.close().catch(() => {});
  }
}

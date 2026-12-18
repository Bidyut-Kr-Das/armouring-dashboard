import amqplib, { type Channel, type ChannelModel, type ConfirmChannel } from "amqplib";

// Confirm channel (armouring, 18-Dec-26): on Vercel a function can be frozen right after it answers, so a publish only
// counts once the broker has acked it (sendConfirmed below), never when it is merely buffered.
let model: ChannelModel | null = null;
let channel: ConfirmChannel | null = null;

async function getModel(): Promise<ChannelModel | null> {
  const url = process.env.RABBITMQ_URL;
  if (!url) return null;

  if (model) return model;

  try {
    const m = await amqplib.connect(url, { timeout: 10_000 }); // never wait forever for an unreachable broker
    model = m;
    // Only this connection's own cache is cleared: a dropped one may report its close after a new one is open.
    const forget = () => {
      if (model !== m) return;
      model = null;
      channel = null;
    };
    m.on("error", (err: Error) => {
      console.error("[RabbitMQ] Connection error:", err);
      forget();
    });
    m.on("close", () => {
      console.log("[RabbitMQ] Connection closed");
      forget();
    });
    return m;
  } catch (err) {
    console.error("[RabbitMQ] Failed to connect:", err);
    return null;
  }
}

export async function getChannel(): Promise<ConfirmChannel | null> {
  if (channel) return channel;

  const m = await getModel();
  if (!m) return null;

  try {
    const ch = await m.createConfirmChannel();
    channel = ch;
    ch.on("error", (err: Error) => {
      console.error("[RabbitMQ] Channel error:", err);
      if (channel === ch) channel = null;
    });
    ch.on("close", () => {
      console.log("[RabbitMQ] Channel closed");
      if (channel === ch) channel = null;
    });
    return ch;
  } catch (err) {
    console.error("[RabbitMQ] Failed to create channel:", err);
    return null;
  }
}

const CONFIRM_MS = 10_000;

/**
 * Runs one publish on the confirm channel and waits for the broker's ack. A connection kept from before a freeze can be a dead
 * socket that never reports `close`: on a failed or late ack the cached connection is dropped and the publish is tried once more.
 * true = acked; false = no RABBITMQ_URL, or both tries failed.
 */
export async function sendConfirmed(label: string, send: (ch: ConfirmChannel) => Promise<unknown>): Promise<boolean> {
  for (let attempt = 1; attempt <= 2; attempt++) {
    const ch = await getChannel();
    if (!ch) {
      console.warn(`[RabbitMQ] No channel, skipping ${label}`);
      return false;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      // The whole send is timed, not just the ack: on a dead socket even assertQueue never answers.
      const work = (async () => {
        await send(ch);
        await ch.waitForConfirms();
      })();
      work.catch(() => {}); // a send given up on below may still fail later: never an unhandled rejection
      await Promise.race([
        work,
        new Promise((_, no) => (timer = setTimeout(() => no(new Error(`no ack in ${CONFIRM_MS} ms`)), CONFIRM_MS))),
      ]);
      return true;
    } catch (err) {
      console.error(`[RabbitMQ] ${label} failed (try ${attempt} of 2):`, err);
      // Forget the connection first; closing a dead socket may never answer, so it is not awaited.
      const dead = model;
      model = null;
      channel = null;
      dead?.close().catch(() => {});
    } finally {
      clearTimeout(timer);
    }
  }
  return false;
}

/** Ready messages and listening workers per queue; null for one that cannot be checked. */
export async function checkQueues(
  names: string[],
): Promise<({ ready: number; workers: number } | null)[]> {
  const m = await getModel();
  if (!m) return names.map(() => null);
  return Promise.all(
    names.map(async (name) => {
      // Own channel: checking a queue that does not exist closes the channel it ran on.
      let ch: Channel | null = null;
      try {
        ch = await m.createChannel();
        ch.on("error", () => {});
        const { messageCount, consumerCount } = await ch.checkQueue(name);
        return { ready: messageCount, workers: consumerCount };
      } catch {
        return null;
      } finally {
        await ch?.close().catch(() => {});
      }
    }),
  );
}

export async function closeConnection(): Promise<void> {
  try {
    await channel?.close();
    await model?.close();
  } catch {
    // ignore cleanup errors
  } finally {
    channel = null;
    model = null;
  }
}

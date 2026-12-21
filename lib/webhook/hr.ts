// HR conversation webhook (user, 21-Dec-26): POST /api/webhook/hr, Authorization: Bearer JOB_SECRET. One message, or
// { messages: [...] }, of a WhatsApp or mail conversation with a candidate; stored in hr_candidate_thread, under the candidate
// its number or mail matches (app/api/webhook/hr/route.ts). The whole message is kept as sent (payload).
//   { "channel": "whatsapp" | "email", "direction": "in" | "out", "phone": "919830012345", "email": "a@b.com",
//     "text": "...", "sentAt": "2026-12-21T10:30:00+05:30" (ISO or epoch ms; default now), "messageId": "wamid...",
//     "candidateId": 123 (optional: names the candidate outright) }
import { z } from "zod";

const Message = z
  .object({
    channel: z.enum(["whatsapp", "email"]),
    direction: z.enum(["in", "out"]).default("in"),
    phone: z.string().trim().max(200).optional(),
    email: z.string().trim().toLowerCase().max(320).optional(),
    text: z.string().max(100_000),
    sentAt: z.union([z.string(), z.number()]).optional(),
    messageId: z.string().trim().min(1).max(500).optional(),
    candidateId: z.union([z.string().regex(/^\d+$/), z.number().int().positive()]).optional(),
  })
  .passthrough()
  .refine((m) => m.phone || m.email || m.candidateId, { message: "phone, email or candidateId is required" });

export type HrMessage = {
  channel: "whatsapp" | "email";
  direction: "in" | "out";
  phone: string | null;
  email: string | null;
  text: string;
  sentAt: Date;
  messageId: string | null;
  candidateId: bigint | null;
  payload: Record<string, unknown>;
};

/** The messages of a request, or why it is refused (the first bad message, by its place). */
export function parseHrMessages(body: unknown, now = new Date()): { messages: HrMessage[] } | { error: string } {
  const list = Array.isArray(body) ? body : body && typeof body === "object" && Array.isArray((body as { messages?: unknown }).messages) ? (body as { messages: unknown[] }).messages : [body];
  if (!list.length || list.length > 500) return { error: "send 1 to 500 messages" };
  const messages: HrMessage[] = [];
  for (const [i, raw] of list.entries()) {
    const m = Message.safeParse(raw);
    if (!m.success) return { error: `message ${i + 1}: ${m.error.issues.map((x) => `${x.path.join(".") || "body"} ${x.message}`).join("; ")}` };
    const at = m.data.sentAt === undefined ? now : new Date(m.data.sentAt);
    if (Number.isNaN(at.getTime())) return { error: `message ${i + 1}: sentAt is not a date` };
    messages.push({
      channel: m.data.channel,
      direction: m.data.direction,
      phone: m.data.phone || null,
      email: m.data.email || null,
      text: m.data.text,
      sentAt: at,
      messageId: m.data.messageId ?? null,
      candidateId: m.data.candidateId === undefined ? null : BigInt(m.data.candidateId),
      payload: raw as Record<string, unknown>,
    });
  }
  return { messages };
}

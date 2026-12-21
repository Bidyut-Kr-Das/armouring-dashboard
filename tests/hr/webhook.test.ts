import { describe, expect, it } from "vitest";
import { parseHrMessages } from "../../lib/webhook/hr.ts";

const now = new Date("2026-12-21T05:00:00Z");

describe("parseHrMessages", () => {
  it("takes one message, defaults direction and time, keeps the payload", () => {
    const r = parseHrMessages({ channel: "whatsapp", phone: "919830012345", text: "Hi", extra: 1 }, now);
    expect("messages" in r && r.messages[0]).toMatchObject({ channel: "whatsapp", direction: "in", phone: "919830012345", email: null, sentAt: now, messageId: null, candidateId: null, payload: { extra: 1 } });
  });
  it("takes a list and { messages }", () => {
    const one = { channel: "email", email: "A@B.com", text: "x", direction: "out", sentAt: "2026-12-20T10:00:00+05:30", candidateId: "7", messageId: "m1" };
    for (const body of [[one, one], { messages: [one, one] }]) {
      const r = parseHrMessages(body, now);
      expect("messages" in r && r.messages.length).toBe(2);
      expect("messages" in r && r.messages[0]).toMatchObject({ email: "a@b.com", direction: "out", candidateId: BigInt(7), messageId: "m1", sentAt: new Date("2026-12-20T04:30:00Z") });
    }
  });
  it("refuses what it cannot store", () => {
    expect(parseHrMessages({ channel: "sms", phone: "1", text: "x" })).toHaveProperty("error");
    expect(parseHrMessages({ channel: "whatsapp", text: "x" })).toHaveProperty("error");
    expect(parseHrMessages({ channel: "whatsapp", phone: "1", text: "x", sentAt: "soon" })).toHaveProperty("error");
    expect(parseHrMessages(null)).toHaveProperty("error");
    expect(parseHrMessages([])).toHaveProperty("error");
  });
});

import { afterEach, expect, test, vi } from "vitest";
import { n8nMail, sendMail } from "../../lib/tender/price-move.ts";

const KEYS = ["N8N_MAIL_URL", "N8N_MAIL_KEY"] as const;
const saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));
afterEach(() => {
  for (const k of KEYS) if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k];
  vi.unstubAllGlobals();
});

test("every mail goes to the general n8n mail workflow once its address and key are set", async () => {
  for (const k of KEYS) delete process.env[k];
  expect(n8nMail()).toBeNull();
  process.env.N8N_MAIL_URL = "https://n8n.example.test/webhook/mail-send";
  expect(n8nMail()).toBeNull(); // the key too
  process.env.N8N_MAIL_KEY = " k1 ";
  expect(n8nMail()).toEqual({ url: "https://n8n.example.test/webhook/mail-send", key: "k1", header: "x-mail-key" });

  const calls: { url: string; init: RequestInit }[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(JSON.stringify({ ok: true, messageId: "m1", threadId: "t1" }), { status: 200 });
  });
  const mail = { to: "a@example.test", cc: "b@example.test", subject: "S", body: "B", ref: "r1" };
  expect(await sendMail(mail)).toBe("m1");
  expect(calls).toHaveLength(1);
  expect(calls[0].url).toBe("https://n8n.example.test/webhook/mail-send");
  expect(calls[0].init.headers).toMatchObject({ "x-mail-key": "k1" });
  expect(JSON.parse(String(calls[0].init.body))).toEqual(mail);

  // a refusal or a failed send is an error for the caller, with what n8n said
  vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ ok: false, error: "Unauthorized" }), { status: 401 }));
  await expect(sendMail(mail)).rejects.toThrow(/n8n 401.*Unauthorized/);
});

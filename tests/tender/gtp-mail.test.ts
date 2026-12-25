// The final GTP mail (lib/tender/gtp-mail.ts). The PDF maker and n8n are fakes: no mail leaves. Made-up rows only.
import { afterEach, expect, it, vi } from "vitest";
import { MailRefused, sendViaN8n } from "../../lib/tender/gtp-mail.ts";

const PDF = Buffer.from("%PDF-made-up");
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it("speaks the n8n workflow's form: key in x-gtp-key, escaped html, the PDF as attachment", async () => {
  vi.stubEnv("GTP_N8N_MAIL_WEBHOOK_URL", "https://n8n.example/hook"); vi.stubEnv("GTP_N8N_MAIL_KEY", "k");
  const answers = [Response.json({ success: true, messageId: "m1" }), Response.json({ success: false, error: "Gmail no" }, { status: 502 }), new Response("gateway", { status: 504 })];
  const fetchFake = vi.fn(async (...args: [string, RequestInit]) => (void args, answers.shift()!));
  vi.stubGlobal("fetch", fetchFake);
  const mail = { to: "a@example.com", cc: "", subject: "S", message: "<b>\nhi", pdf: new Uint8Array(PDF), fileName: "G.pdf" };
  expect(await sendViaN8n(mail)).toBe("m1");
  const init = fetchFake.mock.calls[0][1], body = init.body as FormData;
  expect(init.headers).toEqual({ "x-gtp-key": "k" });
  expect(body.get("html")).toContain("&lt;b&gt;<br>hi");
  expect((body.get("attachment") as File).name).toBe("G.pdf");
  await expect(sendViaN8n(mail)).rejects.toBeInstanceOf(MailRefused);
  await expect(sendViaN8n(mail)).rejects.not.toBeInstanceOf(MailRefused);
});

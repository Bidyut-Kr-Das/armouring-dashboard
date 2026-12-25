// One sent mail from the mail app (user, 16-Dec-26): lib/tender/mail-feed.ts.
import { expect, test, vi } from "vitest";
vi.setConfig({ testTimeout: 60_000 });

import { feedAuthorized, originalMail, SentMail, toEntry } from "../../lib/tender/mail-feed.ts";

const FORWARD = `Please log this.

Warm regards,
Puja Agarwal
+91 88200 44755 | puja.agarwal@laserpowerinfra.com

---------- Forwarded message ---------
From: Ravi Kumar <ravi@alpha-epc.com>
Date: Mon, Dec 15, 2026 at 3:33\u202fPM
Subject: Enquiry for 33 kV XLPE cable - Koradi
substation package
To: <puja.agarwal@laserpowerinfra.com>

Dear Madam, please quote 5 km of 33 kV 3C x 300.`;
const mail = (o: object = {}) => SentMail.parse({ mailbox: "puja.agarwal@laserpowerinfra.com", folder: "[Gmail]/Sent Mail", message_id: "a@mail.gmail.com", thread_id: "19b2c3d4e5f60718", in_reply_to: null, from: "puja.agarwal@laserpowerinfra.com",
  to: ["laserentry.one@gmail.com"], cc: [], bcc: [], subject: "Fwd: Enquiry for cable", date: "2026-12-16 15:20:00", body_text: FORWARD, body_html: null, files: [], ...o });

test("only a mail to an entry address is an enquiry", () => {
  expect(toEntry(mail())).toBe(true);
  expect(toEntry(mail({ to: ["x@y.in"], cc: ["Entry <LaserEntryOne@gmail.com>"] }))).toBe(true);
  expect(toEntry(mail({ to: [], bcc: ["enquiry@laserpowerinfra.com"] }))).toBe(true);
  expect(toEntry(mail({ to: ["enquiry@client.com"], cc: ["laserentry.four@gmail.com"] }))).toBe(false);
});

test("the client's own mail inside the forward", () => {
  expect(originalMail(FORWARD)).toEqual({ from: "Ravi Kumar <ravi@alpha-epc.com>", email: "ravi@alpha-epc.com", date: "2026-12-15 15:33:00", subject: "Enquiry for 33 kV XLPE cable - Koradi substation package" });
  // a colleague's forward in between, Outlook's headers, bold and quoted
  const nested = `fyi\n\n---------- Forwarded message ---------\nFrom: Desk <laserentry.four@gmail.com>\nDate: Tue, Dec 16, 2026 at 10:00 AM\nSubject: Fwd: RFQ\nTo: Puja <puja.agarwal@laserpowerinfra.com>\n\n> *From:* Meena <meena@beta.in>\n> *Sent:* 14 December 2026 11:05\n> *To:* sales@laserpowerinfra.com\n> *Subject:* RFQ AAAC\n>\n> Please quote.`;
  expect(originalMail(nested)).toEqual({ from: "Meena <meena@beta.in>", email: "meena@beta.in", date: "2026-12-14 11:05:00", subject: "RFQ AAAC" });
  expect(originalMail("Noted.\n\nOn Tue, Dec 16, 2026 at 3:20 PM Buyer <b@c.in>\nwrote:\n> hi")).toMatchObject({ email: "b@c.in", date: "2026-12-16 15:20:00" });
  expect(originalMail("Please log a tender.\nFrom: Kolkata to Koradi\nRegards, puja.agarwal@laserpowerinfra.com")).toBeNull();
});

test("a wrong or missing key is refused", () => {
  const req = (k?: string) => new Request("http://x", { headers: k ? { "x-api-key": k } : {} });
  vi.stubEnv("ENQUIRY_FEED_API_KEY", "right");
  expect([feedAuthorized(req("right")), feedAuthorized(req("wrong")), feedAuthorized(req())]).toEqual([true, false, false]);
  vi.stubEnv("ENQUIRY_FEED_API_KEY", "");
  expect(feedAuthorized(req("right"))).toBe(false);
  vi.unstubAllEnvs();
});

test("a bad date or no message id is refused, with the field's name", () => {
  const r = SentMail.safeParse({ from: "a@b.in", date: "16/12/2026" });
  expect(r.error?.issues.map((i) => i.path.join(".")).sort()).toEqual(["date", "message_id"]);
});

// Laser's own mailboxes (Puja, 18-Dec-26): a client's RFQ thread in puja.agarwal@laserpowerinfra.com is linked to its docket, its
// files put on that docket; a thread that matches nothing waits and makes no enquiry. Gmail is a fake.
import { expect, test, vi } from "vitest";
vi.setConfig({ testTimeout: 60_000 });

import type { Mail } from "../../lib/mail/gmail.ts";
import { asSentMail, mailboxConfig, person } from "../../lib/tender/mailbox-feed.ts";

const at = (s: string) => new Date(`${s}+05:30`);
const MAILS: Record<string, Mail> = {
  m1: { gmailId: "m1", threadId: "t1", receivedAt: at("2026-12-02T15:56:00"), sender: "Naveen Kumar <naveen.kumar6@grinfra.com>", to: "Touhid Sk <enquiry@laserpowerinfra.com>",
    cc: "Puneet Sethi <puneet.s@grinfra.com>", subject: "RFQ_Purchase || AACSR Moose Conductor under BRIJ & KRPA", text: "Dear Sir, we require AACSR Moose conductor. Price Basis FIRM.",
    files: [{ name: "Technical Spec AACSR.txt", mimeType: "text/plain", size: 20, data: Buffer.from("AACSR Moose 54/7/3.53 spec") }] },
  m2: { gmailId: "m2", threadId: "t1", receivedAt: at("2026-12-04T18:08:00"), sender: "enquiry@laserpowerinfra.com", to: "naveen.kumar6@grinfra.com", cc: "",
    subject: "RE: RFQ_Purchase || AACSR Moose Conductor under BRIJ & KRPA", text: "Please find our offer.", files: [] },
  m3: { gmailId: "m3", threadId: "t2", receivedAt: at("2026-12-05T10:00:00"), sender: "Someone <x@unknown-party.com>", to: "enquiry@laserpowerinfra.com", cc: "",
    subject: "Requirement of transformers", text: "Please quote.", files: [] },
};

test("settings: only Laser mailboxes", () => {
  vi.stubEnv("ENQUIRY_MAILBOXES", "Puja.Agarwal@laserpowerinfra.com, laserentry.six@gmail.com");
  expect(mailboxConfig().mailboxes).toEqual(["puja.agarwal@laserpowerinfra.com"]);
  vi.unstubAllEnvs();
  expect(person("Naveen Kumar <naveen.kumar6@grinfra.com>")).toEqual({ name: "Naveen Kumar", email: "naveen.kumar6@grinfra.com" });
  const m = asSentMail("t1", [MAILS.m1, MAILS.m2]);
  expect([m.thread_id, m.from, m.date, m.files.length]).toEqual(["gmail:t1", MAILS.m1.sender, "2026-12-02 15:56:00", 1]);
});

// Enquiry mails read straight from Laser's own mailboxes (Puja, 18-Dec-26): the Email Dashboard feed and the mail app's push never
// brought a mail here, so a docket had none of its client's files (ENQ-22325: its RFQ sat in puja.agarwal@laserpowerinfra.com).
// Read-only (gmail.readonly, the app's Google service account with domain-wide delegation, as the order mailbox: lib/mail/gmail.ts):
// nothing is sent, moved, labelled or deleted. Settings: ENQUIRY_MAILBOXES (comma list), ENQUIRY_MAILBOX_QUERY (Gmail search words),
// ENQUIRY_MAILBOX_FIRST_DAYS (how far back the first run reads). Setup: docs/enquiry-mailbox-setup.md.
// Each Gmail thread is one feed thread ("gmail:<id>"), its files kept in the private store like the pushed mails (receiveMail), so the
// matching (lib/tender/mail-match.ts) links it to its docket and annexMailFiles puts its files on that docket, where the GTP reads them.
// These mails are only linked: one that matches no docket waits on the mails page; it never makes an enquiry by itself.
import { listMailIds, readMail, type Mail } from "../mail/gmail.ts";
import type { Feed, FeedPage } from "./mail-ingest.ts";
import { receiveMail, type Put, type SentMail } from "./mail-feed.ts";
import { emailsIn, type FeedThread } from "./mail-match.ts";
import type { Db } from "./sql.ts";

export const DEFAULT_QUERY = "{to:enquiry@laserpowerinfra.com cc:enquiry@laserpowerinfra.com subject:rfq subject:enquiry subject:inquiry subject:tender subject:requirement}";
export const MAX_MAILS = 40;

export function mailboxConfig() {
  const mailboxes = (process.env.ENQUIRY_MAILBOXES ?? "").split(",").map((s) => s.trim().toLowerCase()).filter((s) => /^[^@\s]+@laserpowerinfra\.com$/.test(s));
  const query = process.env.ENQUIRY_MAILBOX_QUERY?.trim() || DEFAULT_QUERY;
  const firstDays = Math.min(120, Math.max(1, Number(process.env.ENQUIRY_MAILBOX_FIRST_DAYS) || 30));
  return { mailboxes, query, firstDays };
}

const ymdHms = (d: Date) => new Date(d.getTime() + 5.5 * 3600_000).toISOString().slice(0, 19).replace("T", " ");
/** "Naveen Kumar <naveen.kumar6@grinfra.com>" -> name and address. */
export function person(header: string) {
  const email = emailsIn(header)[0] ?? "";
  const name = header.replace(/<[^>]*>/g, "").replace(/["']/g, "").trim() || email;
  return { name, email };
}
const people = (h: string) => h.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map((s) => s.trim()).filter(Boolean);

/** A Gmail thread's mails, oldest first, as one mail for receiveMail: the first mail's sender, all texts in order, every file. */
export function asSentMail(threadId: string, mails: Mail[]): SentMail {
  const [first] = mails;
  return {
    message_id: first.gmailId, thread_id: `gmail:${threadId}`, from: first.sender || "unknown@unknown", to: people(first.to), cc: people(first.cc), bcc: [],
    subject: first.subject, date: ymdHms(first.receivedAt),
    body_text: mails.map((m, i) => (i ? `--- ${m.sender}, ${ymdHms(m.receivedAt)} ---\n` : "") + m.text).join("\n\n"), body_html: "",
    files: mails.flatMap((m) => m.files.filter((f) => f.data).map((f) => ({ name: f.name, content_type: f.mimeType, size: f.size, inline: false, content_base64: f.data!.toString("base64") }))),
  };
}

/** The thread as the matching reads it: a mail the client wrote to us directly is its own original (no forward inside). */
export function asThread(t: FeedThread, mails: Mail[], mailbox: string, forwarded: boolean): FeedThread {
  const client = person(mails[0].sender), last = person(mails.at(-1)!.sender);
  return {
    ...t, kind: "mailbox", matched_on: [`mailbox ${mailbox}`], msg_count: mails.length, latest_from: last.name, last_updated: ymdHms(mails.at(-1)!.receivedAt),
    ...(forwarded ? {} : { first_from: client.name, first_from_email: client.email, message_froms: [...new Set(mails.map((m) => person(m.sender).name))] }),
  };
}

type Reader = { list: typeof listMailIds; read: typeof readMail };
/** The feed: the mailboxes' threads that match the query, received since the last run (the first run: firstDays back). */
export function mailboxFeed(db: Db, put: Put, cfg = mailboxConfig(), reader: Reader = { list: listMailIds, read: readMail }): Feed {
  return {
    async page(since, days): Promise<FeedPage> {
      const startedAt = new Date();
      const after = since ? new Date(since) : new Date(Date.now() - (days || cfg.firstDays) * 86_400_000);
      const threads: FeedThread[] = [];
      let next = startedAt;
      for (const mailbox of cfg.mailboxes) {
        // oldest first, at most MAX_MAILS a run: what is left is read from the last one's time on, next run
        const ids = (await reader.list(mailbox, cfg.query, after, 500)).reverse();
        const byThread = new Map<string, Mail[]>();
        let newest: Date | null = null;
        for (const id of ids.slice(0, MAX_MAILS)) {
          const m = await reader.read(mailbox, id, { every: true });
          byThread.set(m.threadId, [...(byThread.get(m.threadId) ?? []), m]);
          newest = m.receivedAt;
        }
        if (ids.length > MAX_MAILS && newest && newest < next) next = newest;
        for (const [threadId, list] of byThread) {
          const mails = list.sort((a, b) => a.receivedAt.getTime() - b.receivedAt.getTime());
          const got = await receiveMail(db, asSentMail(threadId, mails), put);
          threads.push(asThread(got.thread, mails, mailbox, got.original));
        }
      }
      // capped: the next run starts at the newest mail read (Gmail's after: is by day, so a mail may be read twice: it changes nothing)
      return { threads, next_since: next.toISOString(), more: false };
    },
  };
}

// The list of tenders waiting for APS (user, 24-Dec-26). When a run of the automatic APP (auto-app-run.ts) has set a
// tender to Yes, the people chosen on Tender desk > Settings > APS list get one WhatsApp message each, with a CSV file of
// every tender whose APP is Yes and whose APS is not given yet (APM not given, deadline not passed), whoever gave the
// APP: tender ID, organisation, deadline, item, quantity, nearest deadline first.
//   The CSV is put in the app's Google Drive (folder "Tender desk APS lists", lib/drive/oauth-drive.ts) and the message
//   carries its address (type whatsapp_document: file_url, file_name). The WhatsApp service fetches the file from that
//   address, so the file is readable by whoever holds its link.
//   The people are app users (their WhatsApp number is the user's mobile); the setting keeps their user ids.
//   shortcut: a list that could not be sent is not sent again by itself, the next automatic Yes sends the list as it
//   then stands; keep "list owed" in a setting if a missed message ever matters.
import { randomUUID } from "node:crypto";
import type { PrismaClient } from "../generated/prisma/client.ts";
import type { WhatsAppNotification } from "../tender/allocation-reminder.ts";

export const APS_LIST_SETTING = "tender_aps_list_to";
const FOLDER = "Tender desk APS lists";

/** The chosen users' ids as saved; never saved or unreadable = nobody. */
export const apsListTo = (stored: unknown): string[] => (Array.isArray(stored) ? stored.filter((x): x is string => typeof x === "string" && !!x) : []);

export type ApsRow = { referenceNo: string; organization: string | null; deadline: Date | null; tenderBrief: string | null; totalQuantity: string | null; quantity: string | null };

/** The tenders waiting for APS: APP yes, APS and APM not given, deadline not passed; nearest deadline first. */
export const apsRows = (db: PrismaClient, now: Date): Promise<ApsRow[]> =>
  db.tenderMerged.findMany({
    where: { app: "YES", aps: "NOT_DECIDED", apm: "NOT_DECIDED", deleteRequestedAt: null, deadline: { gte: now } },
    orderBy: [{ deadline: "asc" }, { id: "asc" }],
    select: { referenceNo: true, organization: true, deadline: true, tenderBrief: true, totalQuantity: true, quantity: true },
  });

const IST = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
/** "24-Dec-26 15:00", Indian time. */
export function istStamp(d: Date): string {
  const p = Object.fromEntries(IST.formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.day}-${p.month}-${p.year} ${p.hour}:${p.minute}`;
}

/**
 * One cell: on one line, quoted. A tender's words come from a portal, so a cell that starts like a formula (= + - @) is
 * given a leading apostrophe: a spreadsheet then shows it as text and runs nothing.
 */
const cell = (v: string | null) => {
  const s = (v ?? "").replace(/\s+/g, " ").trim();
  return `"${(/^[=+\-@]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
};

/** The CSV as a spreadsheet opens it: UTF-8 with its mark, one tender a line. Quantity as the Decide table shows it. */
export const apsCsv = (rows: ApsRow[]): string =>
  "\uFEFF" +
  [
    ["Tender ID", "Organisation", "Deadline", "Item", "Quantity"].map(cell),
    ...rows.map((r) => [r.referenceNo, r.organization, r.deadline ? istStamp(r.deadline) : "", r.tenderBrief, r.totalQuantity?.trim() ? r.totalQuantity : r.quantity].map(cell)),
  ]
    .map((line) => line.join(","))
    .join("\r\n") +
  "\r\n";

/** The words beside the file. `added`: how many of them the automatic APP set in the run that sends this. */
export const apsText = (tenders: number, added: number, site: string) =>
  `*Tenders waiting for APS*\n\n${tenders} ${tenders === 1 ? "tender has" : "tenders have"} APP yes and ${tenders === 1 ? "waits" : "wait"} for APS${added ? `; ${added} set by the automatic APP just now` : ""}. The list is attached.\n\nDecide: ${site}/tender-desk/decide`;

export type ApsListResult = { tenders: number; people: number; sent: number; said: string };
/** What reaches outside the app; the tests give stand-ins. `put` returns the address the file is fetched from. */
export type ApsListDeps = { put: (name: string, csv: Buffer) => Promise<string>; send: (messages: WhatsAppNotification[]) => Promise<boolean[]>; site: () => string };

const LIVE: ApsListDeps = {
  put: async (name, csv) => {
    const { downloadLinkForAnyone, folderNamed, putInFolder } = await import("../drive/oauth-drive.ts");
    return downloadLinkForAnyone(await putInFolder(await folderNamed(FOLDER), name, csv, "text/csv", "Tenders waiting for APS (tender desk, sent on WhatsApp)"));
  },
  send: async (messages) => {
    const { withNotifier } = await import("../tender/notify.ts");
    return withNotifier(async (publish) => {
      const oks: boolean[] = [];
      for (const m of messages) oks.push(await publish(m));
      return oks;
    });
  },
  site: () => (process.env.AUTH_URL ? new URL(process.env.AUTH_URL).origin : "https://armouring-dashboard-v1.vercel.app"),
};

/**
 * Sends the list as it stands now to the chosen people. Never throws: the APP decisions of the run are already written,
 * so what happened to the message comes back in words. Nothing is put in Drive when there is nobody to send it to.
 */
export async function sendApsList(db: PrismaClient, o: { now?: Date; added?: number; deps?: Partial<ApsListDeps> } = {}): Promise<ApsListResult> {
  const now = o.now ?? new Date();
  const deps = { ...LIVE, ...o.deps };
  const none = (said: string, tenders = 0, people = 0): ApsListResult => ({ tenders, people, sent: 0, said });
  const ids = apsListTo((await db.setting.findUnique({ where: { key: APS_LIST_SETTING } }))?.value);
  if (!ids.length) return none("Not sent: nobody is chosen on Tender desk > Settings > APS list");
  const people = await db.user.findMany({ where: { id: { in: ids }, mobile: { not: null } }, select: { mobile: true }, orderBy: { id: "asc" } });
  if (!people.length) return none("Not sent: none of the chosen people has a WhatsApp number");
  const rows = await apsRows(db, now);
  if (!rows.length) return none("Not sent: no tender waits for APS", 0, people.length);
  const name = `Tenders waiting for APS ${istStamp(now).replace(":", "")}.csv`;
  let url: string;
  try {
    url = await deps.put(name, Buffer.from(apsCsv(rows), "utf8"));
  } catch (e) {
    console.error("[APS list] Drive", e instanceof Error ? e.message : e);
    return none("Not sent: the list could not be put in Google Drive", rows.length, people.length);
  }
  const text = apsText(rows.length, o.added ?? 0, deps.site());
  try {
    const oks = await deps.send(people.map((p) => ({ id: randomUUID(), version: 1, notification_platform: "whatsapp", type: "whatsapp_document", sender: "reminder_engine", recipient: { to: `91${p.mobile}` }, text, file_url: url, file_name: name })));
    const sent = oks.filter(Boolean).length;
    return { tenders: rows.length, people: people.length, sent, said: sent === people.length ? `Sent to ${sent} ${sent === 1 ? "person" : "people"}` : `Sent to ${sent} of ${people.length}: the message queue did not take the rest` };
  } catch (e) {
    console.error("[APS list] WhatsApp", e instanceof Error ? e.message : e);
    return none("Not sent: the message queue could not be reached", rows.length, people.length);
  }
}

import { describe, expect, test } from "vitest";

// The automatic APP's job on a real database (user, 24-Dec-26). It needs a Postgres of its own with the migrations
// applied: it empties the tender tables, so it only ever runs on this computer's. Claude is a stand-in here.
//   TENDER_TEST_DATABASE_URL=postgresql://...@127.0.0.1:5432/x npx vitest run tests/tender-desk/auto-app-run
const URL_ = process.env.TENDER_TEST_DATABASE_URL ?? "";
const local = /@(localhost|127\.0\.0\.1)[:/]/.test(URL_);
if (local) process.env.DATABASE_URL = URL_;

describe.skipIf(!local)("automatic APP: read, decide, record", { timeout: 120_000 }, async () => {
  if (!local) return;
  const { db } = await import("../../lib/db.ts");
  const { autoAppStep } = await import("../../lib/tender-desk/auto-app-run.ts");
  type Facts = import("../../lib/tender-desk/auto-app.ts").Facts;
  type Client = import("../../lib/tender-desk/auto-app.ts").AutoAppClient;

  const later = new Date(Date.now() + 5 * 86_400_000);
  const facts = (f: Partial<Facts> = {}): Facts => ({ product: "ours", family: "LT XLPE cable", scope: "supply", mixed_with: "", quantity_km: null, quantity_quotes: [], ...f });
  /** Stand-in for Claude: answers by a word of the tender's brief, and counts how often it was asked. */
  const asked: string[] = [];
  const answer = (text: string): Facts => {
    const qty = /quantity (\d+)/.exec(text)?.[1];
    const km = qty ? { quantity_km: Number(qty) / 1000, quantity_quotes: [`quantity ${qty}`] } : {};
    if (/turnkey/.test(text)) return facts({ scope: "works", ...km });
    if (/flexible/.test(text)) return facts({ product: "not_ours", family: "flexible wire", ...km });
    if (/led/.test(text)) return facts({ mixed_with: "LED lights", ...km });
    return facts(km);
  };
  const claude = { beta: { messages: { parse: async (p: { messages: { content: string }[] }) => (asked.push(p.messages[0].content), { stop_reason: "end_turn", parsed_output: answer(p.messages[0].content) }) } } } as unknown as Client;
  const tender = (id: number, brief: string, o: Record<string, unknown> = {}) => ({ id, referenceNo: `T/${id}`, tenderType: "GEM", fileId: 1, tenderBrief: brief, aiRelevanceValid: true, deadline: later, ...o });
  const app = async () => Object.fromEntries((await db.tenderMerged.findMany({ select: { id: true, app: true }, orderBy: { id: "asc" } })).map((t) => [t.id, t.app]));
  const note = async (id: number) => (await db.tenderAutoApp.findUnique({ where: { tenderId: id } }))?.note ?? null;

  test("set up: seven tenders waiting, one a person decided, one not relevant, one past its deadline", async () => {
    await db.$executeRawUnsafe(`TRUNCATE tender_auto_app, activity_logs, tender_merged, files, "Items" RESTART IDENTITY CASCADE`);
    await db.file.create({ data: { id: 1, fileName: "test" } });
    await db.items.createMany({ data: [{ itemcode: "A1", itemName: "3 CORE X 185 SQ. MM. AL/ARD (XLPE)", itemSchedule: "BIG POWER CABLE - ARD" }, { itemcode: "A2", itemName: "ACSR DOG", itemSchedule: "7 STRAND" }] });
    await db.tenderMerged.createMany({
      data: [
        tender(1, "xlpe cable quantity 39875"),
        tender(2, "xlpe cable quantity 3000"),
        tender(3, "flexible cable quantity 500"),
        tender(4, "xlpe cable and led luminaire quantity 60"),
        tender(5, "xlpe cable"), // no quantity
        tender(6, "turnkey line with xlpe cable quantity 31500"),
        tender(7, "xlpe cable quantity 20000", { app: "NO" }), // a person said no already
        tender(8, "xlpe cable quantity 20000", { aiRelevanceValid: false }),
        tender(9, "xlpe cable quantity 20000", { deadline: new Date(Date.now() - 86_400_000) }),
      ],
    });
  });

  test("a dry run gives the verdicts and writes nothing", async () => {
    const r = await autoAppStep(db, claude, { dryRun: true });
    expect([r.toRead, r.read, r.yes, r.no, r.left]).toEqual([6, 6, 1, 3, 2]);
    expect(r.rows.find((x) => x.id === 1)).toMatchObject({ verdict: "YES", note: "Yes: our product (LT XLPE cable), 39.88 km", applied: false });
    expect(Object.values(await app()).filter((a) => a !== "NOT_DECIDED")).toEqual(["NO"]); // only the person's
    expect(await db.tenderAutoApp.count()).toBe(0);
  });

  test("the run sets APP where the rule is sure, leaves the rest, and says why", async () => {
    asked.length = 0;
    const r = await autoAppStep(db, claude);
    expect([r.read, r.yes, r.no, r.left, r.waiting, r.stopped]).toEqual([6, 1, 3, 2, 0, null]);
    expect(await app()).toEqual({ 1: "YES", 2: "NO", 3: "NO", 4: "NO", 5: "NOT_DECIDED", 6: "NOT_DECIDED", 7: "NO", 8: "NOT_DECIDED", 9: "NOT_DECIDED" });
    expect([await note(2), await note(3), await note(4), await note(5), await note(6)]).toEqual([
      "No: small quantity, 3 km (LT XLPE cable)",
      "No: not our product (flexible wire)",
      "No: mixed items (LT XLPE cable with LED lights)",
      "Left to a person: quantity not clear (LT XLPE cable)",
      "Left to a person: works or EPC, not supply only (LT XLPE cable)",
    ]);
    expect(await note(7)).toBeNull(); // never read: a person had decided
    expect(asked).toHaveLength(6);
  });

  test("each automatic APP is in the activity log under Auto APP, with its reason", async () => {
    const logs = await db.activityLog.findMany({ orderBy: { recordId: "asc" } });
    expect(logs.map((l) => [l.userName, l.referenceNo, l.details])).toEqual([
      ["Auto APP", "T/1", 'Updated app to "YES" on tender #1 (automatic). Yes: our product (LT XLPE cable), 39.88 km'],
      ["Auto APP", "T/2", 'Updated app to "NO" on tender #2 (automatic). No: small quantity, 3 km (LT XLPE cable)'],
      ["Auto APP", "T/3", 'Updated app to "NO" on tender #3 (automatic). No: not our product (flexible wire)'],
      ["Auto APP", "T/4", 'Updated app to "NO" on tender #4 (automatic). No: mixed items (LT XLPE cable with LED lights)'],
    ]);
  });

  test("run again, nothing is read twice: a tender left to a person is not asked about again", async () => {
    asked.length = 0;
    const r = await autoAppStep(db, claude);
    expect([r.toRead, r.read, asked.length]).toEqual([0, 0, 0]);
  });

  test("a tender whose text changes is read again: the quantity came in, and it is decided", async () => {
    await db.tenderMerged.update({ where: { id: 5 }, data: { quantity: "12000", tenderBrief: "xlpe cable quantity 12000" } });
    asked.length = 0;
    const r = await autoAppStep(db, claude);
    expect([r.read, r.yes, asked.length]).toEqual([1, 1, 1]);
    expect([(await app())[5], await note(5)]).toEqual(["YES", "Yes: our product (LT XLPE cable), 12 km"]);
  });

  test("a person's change stands, and the table says the automatic APP was changed", async () => {
    await db.tenderMerged.update({ where: { id: 2 }, data: { app: "YES" } }); // the person disagrees with the automatic No
    await db.tenderMerged.update({ where: { id: 2 }, data: { tenderBrief: "xlpe cable quantity 3500", quantity: "3500" } }); // and the text changes later
    const r = await autoAppStep(db, claude);
    expect(r.toRead).toBe(0); // decided tenders are not read again
    expect((await app())[2]).toBe("YES");
  });

  test("with no key nothing is read, and the run says so", async () => {
    await db.tenderMerged.create({ data: tender(10, "xlpe cable quantity 15000") });
    const r = await autoAppStep(db, null);
    expect([r.toRead, r.read, r.stopped]).toEqual([1, 0, "CLAUDE_API_KEY is not set"]);
    expect((await app())[10]).toBe("NOT_DECIDED");
  });

  test("an API failure ends the run; what was read before it is kept, the rest waits", async () => {
    const Anthropic = (await import("@anthropic-ai/sdk")).default;
    await db.tenderMerged.create({ data: tender(11, "xlpe cable quantity 900") });
    let n = 0;
    const failing = { beta: { messages: { parse: async (p: { messages: { content: string }[] }) => {
      if (++n === 2) throw new Anthropic.RateLimitError(429, undefined, "rate limited", new Headers());
      return { stop_reason: "end_turn", parsed_output: answer(p.messages[0].content) };
    } } } } as unknown as Client;
    const r = await autoAppStep(db, failing);
    expect([r.toRead, r.read, r.waiting, r.stopped]).toEqual([2, 1, 1, "Claude's rate limit was reached"]);
    expect([(await app())[11], (await app())[10]]).toEqual(["NO", "NOT_DECIDED"]); // newest first: 11 was read, 10 waits
  });

  test("the Decide table shows each reason beside APP, and says when a person changed an automatic APP", async () => {
    const { Prisma } = await import("../../lib/generated/prisma/client.ts");
    const { TX_TENDERS_TABLES } = await import("../../lib/tables/defs-tx-tenders.ts");
    const src = (TX_TENDERS_TABLES as unknown as Record<string, { source: () => InstanceType<typeof Prisma.Sql> }>)["tx-approval"].source();
    const rows = await db.$queryRaw<{ id: number; app: string; autoApp: string | null }[]>(Prisma.sql`SELECT id::int AS id, app, "autoApp" FROM ${src} ORDER BY id::int`);
    expect(rows.filter((r) => r.id <= 7).map((r) => [r.id, r.app, r.autoApp])).toEqual([
      [1, "YES", "Yes: our product (LT XLPE cable), 39.88 km"],
      [2, "YES", "No: small quantity, 3 km (LT XLPE cable) (changed by a person since)"],
      [3, "NO", "No: not our product (flexible wire)"],
      [4, "NO", "No: mixed items (LT XLPE cable with LED lights)"],
      [5, "YES", "Yes: our product (LT XLPE cable), 12 km"],
      [6, "NOT_DECIDED", "Left to a person: works or EPC, not supply only (LT XLPE cable)"],
      [7, "NO", null], // the person's own No: never read
    ]);
  });
});

// The list of tenders waiting for APS, sent when a run has set a Yes (lib/tender-desk/aps-list.ts). Drive and the message
// queue are stand-ins here; the people and their numbers are invented.
describe.skipIf(!local)("the list of tenders waiting for APS", { timeout: 120_000 }, async () => {
  if (!local) return;
  const { db } = await import("../../lib/db.ts");
  const { APS_LIST_SETTING, sendApsList } = await import("../../lib/tender-desk/aps-list.ts");
  type Msg = import("../../lib/tender/allocation-reminder.ts").WhatsAppNotification;

  const now = new Date();
  const day = (n: number) => new Date(now.getTime() + n * 86_400_000);
  const put: { name: string; csv: string }[] = [];
  const sent: Msg[] = [];
  const deps = (o: { refuse?: string; driveDown?: boolean } = {}) => ({
    put: async (name: string, csv: Buffer) => {
      if (o.driveDown) throw new Error("Drive is down");
      put.push({ name, csv: csv.toString("utf8") });
      return "https://files.example.test/list.csv";
    },
    send: async (ms: Msg[]) => ms.map((m) => (sent.push(m), m.recipient.to !== o.refuse)),
    site: () => "https://app.example.test",
  });
  const choose = (ids: string[]) => db.setting.upsert({ where: { key: APS_LIST_SETTING }, create: { key: APS_LIST_SETTING, value: ids }, update: { value: ids } });
  const tender = (id: number, o: Record<string, unknown> = {}) => ({ id, referenceNo: `T/${id}`, tenderType: "GEM", fileId: 1, tenderBrief: `cable ${id}`, organization: `Buyer ${id}`, quantity: "100", app: "YES", deadline: day(5), ...o });
  let withNumber = "", second = "", noNumber = "";

  test("set up: two tenders wait for APS; the others have APS or APM given, no APP yes, or a passed deadline", async () => {
    await db.$executeRawUnsafe(`TRUNCATE tender_auto_app, activity_logs, tender_merged, files RESTART IDENTITY CASCADE`);
    await db.setting.deleteMany({ where: { key: APS_LIST_SETTING } });
    await db.user.deleteMany({ where: { email: { endsWith: "@aps-list.test" } } });
    await db.file.create({ data: { id: 1, fileName: "test" } });
    await db.tenderMerged.createMany({
      data: [
        tender(1, { totalQuantity: "39875" }),
        tender(2, { deadline: day(1) }), // nearest deadline: first on the list
        tender(3, { aps: "YES" }),
        tender(4, { aps: "NO" }),
        tender(5, { apm: "NO" }),
        tender(6, { app: "NOT_DECIDED" }),
        tender(7, { app: "NO" }),
        tender(8, { deadline: day(-1) }),
        tender(9, { deleteRequestedAt: now }),
      ],
    });
    const user = async (name: string, mobile: string | null) => (await db.user.create({ data: { email: `${name}@aps-list.test`, name, mobile } })).id;
    [withNumber, second, noNumber] = [await user("first", "9000000001"), await user("second", "9000000002"), await user("third", null)];
  });

  test("nobody chosen: nothing is put in Drive and nothing is sent", async () => {
    expect(await sendApsList(db, { now, deps: deps() })).toEqual({ tenders: 0, people: 0, sent: 0, said: "Not sent: nobody is chosen on Tender desk > Settings > APS list" });
    await choose([noNumber]);
    expect((await sendApsList(db, { now, deps: deps() })).said).toBe("Not sent: none of the chosen people has a WhatsApp number");
    expect([put.length, sent.length]).toEqual([0, 0]);
  });

  test("the chosen people with a number each get the file: only tenders with APP yes that wait for APS, nearest deadline first", async () => {
    await choose([withNumber, noNumber]);
    const r = await sendApsList(db, { now, added: 1, deps: deps() });
    expect(r).toEqual({ tenders: 2, people: 1, sent: 1, said: "Sent to 1 person" });
    expect(put).toHaveLength(1);
    expect(put[0].name).toMatch(/^Tenders waiting for APS \d\d-[A-Z][a-z]{2}-\d\d \d{4}\.csv$/);
    const lines = put[0].csv.replace(/^\uFEFF/, "").trimEnd().split("\r\n");
    expect(lines[0]).toBe('"Tender ID","Organisation","Deadline","Item","Quantity"');
    expect(lines.slice(1).map((l) => l.split(",").filter((_, i) => i !== 2))).toEqual([['"T/2"', '"Buyer 2"', '"cable 2"', '"100"'], ['"T/1"', '"Buyer 1"', '"cable 1"', '"39875"']]);
    // The message is what the notification service takes for a document.
    expect(sent).toHaveLength(1);
    const { id, text, ...rest } = sent[0];
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(rest).toEqual({ version: 1, notification_platform: "whatsapp", type: "whatsapp_document", sender: "reminder_engine", recipient: { to: "919000000001" }, file_url: "https://files.example.test/list.csv", file_name: put[0].name });
    expect(text).toBe("*Tenders waiting for APS*\n\n2 tenders have APP yes and wait for APS; 1 set by the automatic APP just now. The list is attached.\n\nDecide: https://app.example.test/tender-desk/decide");
  });

  test("a message the queue does not take is said; a Drive failure sends nothing", async () => {
    await choose([withNumber, second]);
    sent.length = 0;
    expect((await sendApsList(db, { now, deps: deps({ refuse: "919000000002" }) })).said).toBe("Sent to 1 of 2: the message queue did not take the rest");
    expect(sent.map((m) => m.recipient.to)).toEqual(["919000000001", "919000000002"]);
    sent.length = 0;
    expect(await sendApsList(db, { now, deps: deps({ driveDown: true }) })).toEqual({ tenders: 2, people: 2, sent: 0, said: "Not sent: the list could not be put in Google Drive" });
    expect(sent).toHaveLength(0);
  });

  test("when no tender waits for APS nothing is sent", async () => {
    await db.tenderMerged.updateMany({ data: { aps: "YES" } });
    put.length = 0;
    expect(await sendApsList(db, { now, deps: deps() })).toEqual({ tenders: 0, people: 2, sent: 0, said: "Not sent: no tender waits for APS" });
    expect(put).toHaveLength(0);
  });
});

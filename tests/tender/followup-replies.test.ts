// Replies read from Evolution's RabbitMQ queue (readReplies): only messages sent after the ask, from its phone, each judged once.
import { expect, it } from "vitest";
process.env.TZ = "UTC"; // as Vercel

import { writtenCallBack, callBackTime } from "../../lib/tender/followup";

it("the call-back day and time are read from the words when the judge cannot be reached (user, 23-Dec-26)", () => {
  const now = new Date("2026-12-23T06:12:00Z");
  for (const [text, want] of [
    ["CALL BACK 23.12.2026 5 PM", "2026-12-23 17:00"], ["CALL BACK 24.12.2026 3PM FOR TARGET PRICE", "2026-12-24 15:00"], ["call back 24.12.26 4.30 pm", "2026-12-24 16:30"],
    ["no response, call back 27/12   //", "2026-12-27 10:00"], ["not finalising yet, call back 3/01 // asked to call 17dec", "2027-01-03 10:00"], ["call 28th dec, client is taking time // call monday 14th dec", "2026-12-28 10:00"],
    ["will give target rate today evening, call today at 6pm on 23/12. Wants to meet on 1st week of January", "2026-12-23 18:00"], ["call tomorrow 3 pm", "2026-12-24 15:00"],
    ["TENDER DATE EXTENDED 29.01.2027", null], ["ORDER PLACED TO ANOTHER PARTY // CALL BACK 24.12.2026", null], ["CALL BACK LATER", null], ["call back 31.02.2027", null], ["call after 2 days", null],
  ] as const) expect([text, writtenCallBack(text, now)]).toEqual([text, want]);
  expect(writtenCallBack("call tomorrow 3 pm", now, false)).toBeNull(); // the day it was written is not known
  expect(callBackTime("2026-12-24 16:30")).toEqual(new Date("2026-12-24T11:00:00Z"));
});

import { describe, expect, it } from "vitest";
import { experienceMonths, normalizeCallStatus, normalizeSalary, normalizeStatus, showExperience } from "../../lib/hr/normalize.ts";

describe("normalizeCallStatus", () => {
  it("keeps the plain words, without a remark", () => {
    expect(normalizeCallStatus("WALK IN")).toEqual({ callStatus: "WALK IN", callRemark: null });
    expect(normalizeCallStatus("Walk in")).toEqual({ callStatus: "WALK IN", callRemark: null });
    expect(normalizeCallStatus("Not responding")).toEqual({ callStatus: "COULD NOT CONNECT", callRemark: "Not responding" });
    expect(normalizeCallStatus("  ")).toEqual({ callStatus: null, callRemark: null });
  });
  it("moves dates and callers to the remark", () => {
    const r = normalizeCallStatus("Interested\nWalk-in-Interview\nDate- 01.04.2022\n\n(Call by Ankita Dutta)");
    expect(r.callStatus).toBe("WALK IN");
    expect(r.callRemark).toContain("Ankita Dutta");
    expect(normalizeCallStatus("Interested         15-Dec-2021").callStatus).toBe("INTERESTED");
    expect(normalizeCallStatus("Interested\nZoom Call Interview\nDate- 31.03.2022").callStatus).toBe("ONLINE");
    expect(normalizeCallStatus("Not Interested for Job changes\n(Call by- Ankita Dutta)").callStatus).toBe("NOT INTERESTED");
    expect(normalizeCallStatus("Different Product Segment\n(Trasformation)\nNot Interested)").callStatus).toBe("DIFFERENT PRODUCT LINE");
    expect(normalizeCallStatus("He will confirme the date on Monday\n\nNot responding (13-12-2021 at 04:53 PM)").callStatus).toBe("COULD NOT CONNECT");
    expect(normalizeCallStatus("AVAILABLE ON 24-MAY-2022 (TUESDAY) BY 2:15 (VERTUALLY)").callStatus).toBe("ONLINE");
    expect(normalizeCallStatus("Ask for company profile. Company profile sent to he").callStatus).toBe("COMPANY PROFILE TO BE SENT");
    expect(normalizeCallStatus("want work from home").callStatus).toBe("NOT INTERESTED");
    expect(normalizeCallStatus("something else").callStatus).toBe("OTHER");
  });
});

describe("normalizeStatus", () => {
  it("one word per meaning", () => {
    expect(["Not Suitable", "Not confident", "Rejecte", "Rejected In Technical Round", "Candidate has not attended the interview", "Interview Given Now He Is On Hold", "Will Give The Interview Later", "Call Not Connected", "Switch off", "Not Available"].map(normalizeStatus)).toEqual([
      "NOT SUITABLE", "NOT SUITABLE", "REJECTED", "REJECTED", "NO SHOW", "ON HOLD", "INTERESTED, NOT SCHEDULED", "NOT ANSWERING", "NOT ANSWERING", "NOT ANSWERING",
    ]);
    expect(normalizeStatus("")).toBeNull();
    expect(normalizeStatus("odd thing")).toBe("ODD THING");
  });
});

describe("normalizeSalary", () => {
  it("lakhs a year as a bare number", () => {
    expect(["INR 3.0 L", "3L", "1.80L", "7.50 LPA", "11 L", "7.5", "20K", "40000", "25L - 26L", "INR 0.0 L", "", "ask"].map(normalizeSalary)).toEqual(["3", "3", "1.8", "7.5", "11", "7.5", "2.4", "4.8", "25-26", null, null, "ask"]);
  });
});

describe("experienceMonths", () => {
  it("reads the sheet's spellings", () => {
    expect(["7Y 0 M", "5Y 7 M", "10Y", "6y", "1.5Y", "12 Years", "4y 6m", "8", "0Y 0 M", "13+ yrs", "30+y", "12 Yeasr", "0 (fresher)", "fresher", ""].map(experienceMonths)).toEqual([84, 67, 120, 72, 18, 144, 54, 96, 0, 156, 360, 144, 0, null, null]);
  });
  it("shows years and months", () => expect([0, 5, 12, 90].map(showExperience)).toEqual(["0 m", "5 m", "1 y", "7 y 6 m"]));
});

import { describe, expect, it } from "vitest";
import { requisitions } from "../../lib/tender/logistics.ts";

describe("Planning: full addresses with contact, drum details (Puja, 16-Dec-26)", () => {
  it("merges each full address with its contact column, without repeating a number already in the address", () => {
    const [r] = requisitions([{
      col_1: "LASER MFG SALE", "REQ NO": "LP_S-4947", "LOADING AREA(ERP)": "DHULAGARH",
      "LOADING POINT FULL ADDRESS \n(WITH CONTACT DETAILS)": "Plot No. PPB-1, Food & Poly Park, NH6, Dhulagori, Howrah - 711302",
      "CONTACT PERSON NAME@NUMBER": "Abhijit@9876543210",
      "UNLOADING AREA (ERP)": "Kustia", "CONTACT PERSON NAME@NUMBER_2": "Avishek@9903064687",
      "UNLOADING POINT FULL ADDRESS \n(WITH CONTACT DETAILS)": "Godown 14, Kustia Road, Kolkata - 700039, CONTACT DETAILS - Avishek Bhattacharya, 9903064687",
      "DRUM TYPE": "WOODEN", "DRUM SIZE": "DRUM - 54 X 20 X 36 X 2.5", "NO OF DRUMS": "8", "WEIGHT PER DRUM(APPROX) KG": "805", "DALA LENGTH\n(FT)": "22",
    }], []);
    expect(r.loadingAddress).toBe("Plot No. PPB-1, Food & Poly Park, NH6, Dhulagori, Howrah - 711302 | Contact: Abhijit 9876543210");
    expect(r.unloadingAddress).toBe("Godown 14, Kustia Road, Kolkata - 700039, CONTACT DETAILS - Avishek Bhattacharya, 9903064687");
    expect(r).toMatchObject({ drumType: "WOODEN", drumSize: "DRUM - 54 X 20 X 36 X 2.5", drums: "8", weightPerDrumKg: "805", dalaLengthFt: "22" });
  });
});

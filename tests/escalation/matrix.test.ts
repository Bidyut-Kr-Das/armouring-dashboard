import { describe, expect, it } from "vitest";
import { DEFAULT_MATRIX, levelsOf, matrixOf, placesOf, withoutPerson, withPerson, type Matrix } from "../../lib/escalation/matrix.ts";

const S = "drum-po-delivery";
const order = (m: Matrix) => m.sections[S].map((s) => `${s.personId}:${s.afterDays}`);
const ok = (r: Matrix | string): Matrix => {
  if (typeof r === "string") throw new Error(r);
  return r;
};

describe("escalation matrix", () => {
  it("starts from the MD's brief and reads a section's levels in order", () => {
    expect(matrixOf(null)).toBe(DEFAULT_MATRIX);
    expect(levelsOf(DEFAULT_MATRIX, S)).toEqual([{ to: "Sanjay", afterDays: 2, userId: null }, { to: "MD", afterDays: 5, userId: null }]);
    // a step of a person who is gone, and a section the app no longer has, are dropped
    const m = matrixOf({ people: [{ id: "a", name: "A", userId: "u1" }], sections: { [S]: [{ personId: "a", afterDays: 3 }, { personId: "gone", afterDays: 9 }], old: [{ personId: "a", afterDays: 1 }] } });
    expect(m.sections).toEqual({ [S]: [{ personId: "a", afterDays: 3 }] });
    expect(placesOf(m, "a")).toMatchObject([{ key: S, level: 1, of: 1, afterDays: 3 }]);
  });

  it("adds a person at the level asked; the others keep their order around them", () => {
    const m = ok(withPerson(DEFAULT_MATRIX, { id: null, name: " Abhijit ", userId: "u9", steps: [{ section: S, level: 2, afterDays: 4 }] }, "n1"));
    expect(m.people.at(-1)).toEqual({ id: "n1", name: "Abhijit", userId: "u9" });
    expect(order(m)).toEqual(["sanjay:2", "n1:4", "md:5"]);
    // a level past the end is the last one; saving a person unchanged changes nothing
    expect(order(ok(withPerson(DEFAULT_MATRIX, { id: null, name: "Z", userId: null, steps: [{ section: S, level: 9, afterDays: 8 }] }, "z")))).toEqual(["sanjay:2", "md:5", "z:8"]);
    expect(order(ok(withPerson(m, { id: "sanjay", name: "Sanjay Kumar", userId: null, steps: [{ section: S, level: 1, afterDays: 2 }] }, "x")))).toEqual(["sanjay:2", "n1:4", "md:5"]);
    // leaving a section: the levels after move up; a section not sent stays as it is
    expect(order(ok(withPerson(m, { id: "sanjay", name: "Sanjay", userId: null, steps: [{ section: S, level: null, afterDays: 0 }] }, "x")))).toEqual(["n1:4", "md:5"]);
    expect(order(ok(withPerson(m, { id: "md", name: "MD sir", userId: "u1", steps: [] }, "x")))).toEqual(["sanjay:2", "n1:4", "md:5"]);
    expect(order(withoutPerson(m, "n1"))).toEqual(["sanjay:2", "md:5"]);
  });

  it("refuses what would not work", () => {
    const put = (level: number | null, afterDays: number, more: Partial<{ id: string | null; name: string; userId: string | null }> = {}) =>
      withPerson({ ...DEFAULT_MATRIX, people: [{ id: "sanjay", name: "Sanjay", userId: "u1" }, DEFAULT_MATRIX.people[1]] }, { id: null, name: "New", userId: null, ...more, steps: [{ section: S, level, afterDays }] }, "n");
    expect(put(1, 3)).toMatch(/level 2 \(Sanjay, 2 days\) cannot come sooner than level 1 \(New, 3 days\)/);
    expect(put(3, 4)).toMatch(/level 3 \(New, 4 days\) cannot come sooner than level 2 \(MD, 5 days\)/);
    expect(put(1, 1.5)).toMatch(/whole number/);
    expect(put(1, 1, { name: " " })).toBe("Give the person's name.");
    expect(put(1, 1, { name: "sanjay" })).toBe("sanjay is already in the matrix.");
    expect(put(null, 0, { userId: "u1" })).toBe("That user is already linked to Sanjay.");
    expect(put(1, 1, { id: "nobody" })).toMatch(/no longer in the matrix/);
  });
});

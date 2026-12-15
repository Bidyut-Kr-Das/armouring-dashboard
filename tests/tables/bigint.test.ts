import { expect, test } from "vitest";
import { bigintValue } from "../../lib/tables/query.ts";

test("bigint cells become JSON-safe: a number when exact, else text", () => {
  expect(bigintValue(BigInt(42))).toBe(42);
  expect(bigintValue(BigInt(2) ** BigInt(60))).toBe("1152921504606846976");
  expect(() => JSON.stringify({ id: bigintValue(BigInt(7)) })).not.toThrow();
});

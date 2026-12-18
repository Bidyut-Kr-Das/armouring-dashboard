/**
 * Self-check for the deadline shift. Run with:
 *
 *   pnpm exec tsx lib/deadline-shift.check.ts
 */
import assert from "node:assert/strict";
import { deadlineShift } from "./deadline-shift";

const d12 = new Date("2026-12-12T00:00:00+05:30");
const d22 = new Date("2026-12-22T00:00:00+05:30");
const d25 = new Date("2026-12-25T00:00:00+05:30");

// No new date never clears the deadline.
assert.equal(deadlineShift(d12, null), null);
assert.equal(deadlineShift(d12, undefined), null);

// First date on a tender: nothing to keep as previous.
assert.deepEqual(deadlineShift(null, d12), { deadline: d12 });

// 12 -> 22 -> 25.
assert.deepEqual(deadlineShift(d12, d22), { deadline: d22, previousDeadline: d12 });
assert.deepEqual(deadlineShift(d22, d25), { deadline: d25, previousDeadline: d22 });

// Same or earlier date: no change.
assert.equal(deadlineShift(d22, new Date(d22)), null);
assert.equal(deadlineShift(d25, d22), null);

console.log("deadline-shift: ok");

// GTP / CSD / drum drawing per item line (Puja, 15-Dec-26): made only when required, only on a click.
import { test, vi } from 'vitest';
vi.setConfig({ testTimeout: 30_000 });
import assert from 'node:assert/strict';
import { isRequired } from '../../lib/tender/item-docs.ts';

test('required: the line wins, a blank line follows the docket', () => {
  assert.equal(isRequired(null, 'Required as per Client'), true);
  assert.equal(isRequired('', 'Not required'), false);
  assert.equal(isRequired('Not required', 'Required'), false);
  assert.equal(isRequired('Required', null), true);
  assert.equal(isRequired(null, null), false);
  assert.equal(isRequired(null, 'NA'), false);
});

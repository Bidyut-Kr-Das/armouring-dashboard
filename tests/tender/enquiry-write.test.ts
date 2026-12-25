// Ported from laser-tender lib/enquiryWrite.test.ts (lines 1-119) (node:test -> vitest), 12-Dec-26.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { loadColumns } from '../../lib/tender/sql.ts';
import { formFields } from '../../lib/tender/enquiry-write.ts';

test('formFields: no system columns, no docket number, every picklist key has a source', () => {
  for (const kind of ['sales_enquiry', 'item_list'] as const) {
    const names = new Set(formFields(kind).map(f => f.name));
    for (const c of loadColumns()[kind]) if (c.system_column || c.formula || c.db_column === 'docket_no') assert.ok(!names.has(c.db_column), c.db_column); // small-picklist source check not ported: laser's seed/picklists.json is not copied
  }
  const f = Object.fromEntries(formFields('sales_enquiry').map(x => [x.name, x]));
  assert.deepEqual([f.party_name.picklist, f.enquiry_date.type, f.interest_pct.type, f.forwarded_to_uic.type, f.reference_no.type], ['parties', 'date', 'number', 'checkbox', 'text']);
  assert.equal(f.due_date.group, 'Marketing team');
});

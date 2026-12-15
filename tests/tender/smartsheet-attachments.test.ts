// Smartsheet attachments annexed to their dockets (Puja, 15-Dec-26).
import { test, vi } from 'vitest';
vi.setConfig({ testTimeout: 30_000 });
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import type { Db } from '../../lib/tender/sql.ts';
import { schemaSql } from './_schema.ts';
import { attachmentTarget, syncSmartsheetAttachments } from '../../lib/tender/smartsheet-attachments.ts';

test('row, comment and link attachments land on their docket; a repeat run only refreshes; a click gets a fresh link', async () => {
  const db = new PGlite() as unknown as Db;
  await (db as unknown as PGlite).exec(schemaSql());
  await db.query(`INSERT INTO enquiry (docket_no, master, smartsheet_row_id, source_sheet_id) VALUES ('ENQ-100-25-26', 'smartsheet', 11, 5621905471000452)`);
  const get = async (p: string) => {
    if (p.startsWith('/sheets/5621905471000452/attachments?')) return { totalPages: 1, data: [
      { id: 901, name: 'BOQ.pdf', attachmentType: 'FILE', parentType: 'ROW', parentId: 11, sizeInKb: 10 },
      { id: 902, name: 'Spec link', attachmentType: 'LINK', parentType: 'ROW', parentId: 11, url: 'https://example.com/spec' },
      { id: 903, name: 'Clarification.pdf', attachmentType: 'FILE', parentType: 'COMMENT', parentId: 77 },
      { id: 904, name: 'Other.pdf', attachmentType: 'FILE', parentType: 'ROW', parentId: 99 },
    ] };
    if (p.startsWith('/sheets/5621905471000452/discussions')) return { totalPages: 1, data: [{ parentId: 11, parentType: 'ROW', comments: [{ id: 77 }] }] };
    if (p === '/sheets/5621905471000452/attachments/901') return { url: 'https://s3.example/fresh' };
    return { totalPages: 1, data: [] };
  };
  const r = await syncSmartsheetAttachments(db, { get });
  assert.equal(r.annexed, 3);
  assert.equal(r.noDocket, 1);
  const again = await syncSmartsheetAttachments(db, { get });
  assert.equal(again.annexed, 0);
  assert.equal(again.updated, 3);
  const rows = (await db.query(`SELECT id::text, filename, kind, storage_path FROM attachment ORDER BY smartsheet_attachment_id`)).rows;
  assert.deepEqual(rows.map(x => x.filename), ['BOQ.pdf', 'Spec link', 'Clarification.pdf']);
  assert.equal(rows[2].kind, 'FILE (comment)');
  assert.equal(await attachmentTarget(db, rows[0].id, get), 'https://s3.example/fresh');
  assert.equal(await attachmentTarget(db, rows[1].id, get), 'https://example.com/spec');
});

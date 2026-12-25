// CSD Manager and CSD Executive (Deepak, 22-Dec-26): the Manager asks everything first in one token, then instructs the Executive,
// then checks the drawing against its checklist; every mistake found is added to the checklist.
import { test, vi } from 'vitest';
vi.setConfig({ testTimeout: 60_000 });
import assert from 'node:assert/strict';
import { csdSpec, csdSvg } from '../../lib/tender/csd.ts';
import { checkDrawing, managerQuestions } from '../../lib/tender/csd-manager.ts';
const ITEM = '3 CORE X 300 SQ. MM. AL/ARM - STRIP (XLPE) - 11 KV';
const GTP = { condScreen: '0.3', insScreen: '0.3', metalScreen: 'Cu tape 0.045 mm', innerThk: '0.7', armour: '4.0 x 0.8 strip', outerThk: '2.68', outerMaterial: 'FRLS PVC ST-2', outerColour: 'Blue' };

test('the Executive draws to the standard: 3 black fillers in each gap, cores touching, sheath in the GTP colour', () => {
  const d = csdSvg(csdSpec(ITEM, GTP), { docket: 'ENQ-1', item: ITEM, code: 'FA1300004', date: '2026-12-22' }, 'dimensioned', { drgNo: 'CSD-FA1300004' });
  assert.equal(d.picture.fillers, 9);
  assert.equal(d.picture.fillersPerGap, 3);
  assert.equal(d.picture.coresTouch, true);
  assert.equal(d.picture.drgNo, 'CSD-FA1300004');
  assert.match(d.svg, /#1f4e9c/);                       // blue outer sheath
  assert.match(d.svg, /Outer sheath: FRLS PVC ST-2, Blue, 2\.68 mm/);
  assert.match(d.svg, /Filler: black, non-hygroscopic/);
  const bw = csdSvg(csdSpec(ITEM, GTP), { docket: 'ENQ-1', item: ITEM, date: '2026-12-22' }, 'pictorial', { colour: false });
  assert.equal(bw.picture.colour, false);
  assert.doesNotMatch(bw.svg, /#1f4e9c/);
});

test('the Manager asks every open point first, together; the sheath colour is never assumed', () => {
  const q = managerQuestions(csdSpec(ITEM, {}), {});
  const keys = q.map((x) => x.key);
  for (const k of ['drgNo', 'colour', 'dimensions', 'copy', 'fillerType', 'values.outerColour', 'values.outerMaterial']) assert.ok(keys.includes(k), k);
  assert.equal(managerQuestions(csdSpec(ITEM, GTP), { drgNo: 'X', colour: 'Colour', dimensions: 'With dimensions', copy: 'Internal copy', fillerType: 'Solid', values: GTP }).length, 0);
});

test('the checklist fails a drawing that breaks a rule', () => {
  const spec = csdSpec(ITEM, GTP);
  const d = csdSvg(spec, { docket: 'ENQ-1', item: ITEM, date: '2026-12-22' }, 'dimensioned', { drgNo: 'A-1' });
  const ok = checkDrawing(spec, d.picture, { drgNo: 'A-1', colour: 'Colour', values: GTP }, ITEM, { title: `CSD FOR- ${ITEM}`, complete: true, missing: [] });
  assert.deepEqual(ok.filter((c) => !c.pass).map((c) => c.id), []);
  const bad = checkDrawing(spec, { ...d.picture, fillersPerGap: 1, outerColour: 'Black' }, { drgNo: 'B-2', colour: 'Black and white', values: GTP }, ITEM, { title: 'x', complete: true, missing: [] });
  assert.deepEqual(bad.filter((c) => !c.pass).map((c) => c.id).sort(), ['colourMode', 'drgNo', 'filler', 'sheathColour', 'title']);
});

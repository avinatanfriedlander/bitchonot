import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as K from '../src/control-logic.js';

const row = (name, claude, stage, prio = '', mgr = 'א- אבינתן', exec = '') => ({ a: [name, claude, stage, 'יד שנייה', 'הערה', prio, mgr, 'ב- רוחמי'], b: ['', exec, '', '', '', '', '', '', ''] });
function data(rows, extra = {}) {
  return { a: rows.map((r) => r.a), b: rows.map((r) => r.b), pending: [], requests: [], system: [], messages: [], hides: [], meetings: [], ...extra };
}

test('clients(): skips empty, stage-less and "לא רלוונטי" rows; row numbers follow the sheet', () => {
  const d = data([row('כהן', '', 'א - בטחונות'), row('', '', 'א - בטחונות'), row('לוי', '', ''), row('דוד', '', 'לא רלוונטי'), row('שמש', '', 'ב - הגשה', 'דחוף')]);
  const cs = K.clients(d);
  assert.deepEqual(cs.map((c) => [c.name, c.row, c.urgent]), [['כהן', 2, false], ['שמש', 6, true]]);
  assert.equal(cs[0].mgr, 'אבינתן');
  assert.equal(cs[0].op, 'רוחמי');
});

test('waitingParts(): counts what waits for the chosen person only', () => {
  const today = new Date(2026, 11, 20);
  const d = data([
    row('א', '', 'א - בטחונות', 'דחוף'),
    row('ב', '', 'א - בטחונות', 'דחוף', 'ב- רפאל'),
    row('ג', '⏸️ ממתין להנחיה מאבינתן', 'א - בטחונות'),
    row('ד', '', 'ב - הגשה', '', 'א- אבינתן', '1.12.26'),
    row('ה', '', 'יא - פגישה עם אבינתן'),
  ], { pending: [{ id: 'p1', owner: 'אבינתן', createdAt: '2026-12-19T10:00:00' }, { id: 'p2', owner: 'רפאל', createdAt: '2026-12-19T10:00:00' }] });
  const w = K.waitingParts(d, 'אבינתן', {}, today);
  assert.equal(w.mine.length, 1);
  assert.deepEqual(w.urgent.map((c) => c.name), ['א']);
  assert.deepEqual(w.halted.map((c) => c.name), ['ג']);
  assert.deepEqual(w.late.map((c) => c.name), ['ד']);
  assert.deepEqual(w.meeting.map((c) => c.name), ['ה']);
  assert.equal(w.total, 4);
  const r = K.waitingParts(d, 'רפאל', {}, today);
  assert.equal(r.total, 2); // p2 + הדחוף של רפאל; בלי "מחכה להנחיה" ובלי פגישות
});

test('waitingParts(): answered items (gone) and hidden clients drop out', () => {
  const today = new Date(2026, 11, 20);
  const d = data([row('א', '', 'א - בטחונות', 'דחוף')], { pending: [{ id: 'p1', owner: 'אבינתן', createdAt: '' }] });
  d.hides = ['client|אבינתן|א|א - בטחונות'];
  const w = K.waitingParts(d, 'אבינתן', { p1: true }, today);
  assert.equal(w.total, 0);
  assert.equal(w.off.length, 1);
});

test('date helpers', () => {
  assert.equal(K.toSheetDate('2026-12-22'), '22.12.26');
  assert.equal(K.toSheetDate(''), '');
  assert.equal(K.toInputDate(K.parseDate('5.1.27')), '2027-01-05');
  assert.equal(K.toInputDate(K.parseDate('2026-12-22')), '2026-12-22');
  assert.equal(K.parseDate('שטויות'), null);
  assert.equal(K.meetDate('2026-12-22T10:30:00'), '22.12.2026, 10:30');
});

test('stageKey orders Hebrew letter stages', () => {
  assert.ok(K.stageKey('יא - פגישה') > K.stageKey('י - חתימות'));
  assert.ok(K.stageKey('ב - הגשה') > K.stageKey('א - בטחונות'));
  assert.equal(K.stageKey('בלי אות'), 999);
});

test('pcState: heartbeat within 10 minutes is ok', () => {
  const now = new Date('2026-12-20T22:00:00');
  assert.equal(K.pcState([{ id: 'heartbeat', lastRun: '2026-12-20T21:55:00' }], now).cls, 'ok');
  assert.equal(K.pcState([{ id: 'heartbeat', lastRun: '2026-12-20T21:00:00' }], now).cls, 'bad');
  assert.equal(K.pcState([], now).cls, '');
});

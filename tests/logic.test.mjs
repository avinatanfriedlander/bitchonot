import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  progress, buildChecklist, sortClients, matchesSearch,
  defaultReminderText, toCsv, formatWho,
} from '../src/logic.js';

const mk = (n, f = () => ({})) => Array.from({ length: n }, (_, i) => ({ done: false, removed: false, ...f(i) }));

test('progress ignores removed items: 30 items, 2 removed, 14 done → 50%', () => {
  const items = mk(30, (i) => ({ removed: i < 2, done: i >= 2 && i < 16 }));
  assert.deepEqual(progress(items), { done: 14, total: 28, percent: 50, complete: false });
});

test('progress with every item removed has no percent and is not complete', () => {
  assert.deepEqual(progress(mk(3, () => ({ removed: true }))), { done: 0, total: 0, percent: null, complete: false });
});

test('progress is complete at 100% of active items', () => {
  const r = progress(mk(4, (i) => ({ done: i < 3, removed: i === 3 })));
  assert.equal(r.complete, true);
  assert.equal(r.percent, 100);
});

test('buildChecklist keeps order and optional flag', () => {
  const out = buildChecklist([
    { title: 'ב', optional: true, position: 2 },
    { title: 'א', optional: false, position: 1 },
  ]);
  assert.deepEqual(out, [
    { title: 'א', optional: false, manual: false, removed: false, done: false, position: 1 },
    { title: 'ב', optional: true, manual: false, removed: false, done: false, position: 2 },
  ]);
});

test('sortClients: lower percent first, completed last', () => {
  const clients = [{ id: 'c', name: 'ג' }, { id: 'a', name: 'א' }, { id: 'b', name: 'ב' }];
  const p = { a: { percent: 80, complete: false }, b: { percent: 40, complete: false }, c: { percent: 100, complete: true } };
  assert.deepEqual(sortClients(clients, p).map((c) => c.id), ['b', 'a', 'c']);
});

test('matchesSearch matches part of the name with surrounding spaces', () => {
  assert.equal(matchesSearch({ name: 'משפחת לוי' }, ' לוי '), true);
  assert.equal(matchesSearch({ name: 'משפחת לוי', lawyer: 'דנה כהן' }, 'דנה'), true);
  assert.equal(matchesSearch({ name: 'משפחת לוי' }, 'כהן'), false);
  assert.equal(matchesSearch({ name: 'משפחת לוי' }, '   '), true);
});

test('defaultReminderText', () => {
  assert.equal(defaultReminderText('שמאות', 'משפחת לוי'), 'תזכורת: שמאות – משפחת לוי');
});

test('toCsv starts with BOM and escapes quotes', () => {
  const csv = toCsv(
    [{ id: '1', name: 'משפחת "כהן"', deal_type: 'יד שנייה', bank: 'לאומי', lawyer: '' }],
    { 1: [{ title: 'שמאות', done: false, removed: false }, { title: 'ביטוח חיים', done: true, removed: false }] },
  );
  assert.ok(csv.startsWith('﻿'));
  const [header, row] = csv.slice(1).split('\r\n');
  assert.equal(header, '"שם לקוח","סוג עסקה","בנק","עורך דין","אחוז","מסמכים חסרים"');
  assert.equal(row, '"משפחת ""כהן""","יד שנייה","לאומי","","50%","שמאות"');
});

test('formatWho uses Israel time', () => {
  assert.equal(formatWho('רפאל', '2026-12-20T12:03:00Z'), 'רפאל · 20.12 14:03');
});

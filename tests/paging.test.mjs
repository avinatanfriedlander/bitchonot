import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fetchAllPages } from '../src/logic.js';

test('fetchAllPages: אוסף את כל השורות גם מעבר לגודל עמוד אחד', async () => {
  const rows = Array.from({ length: 2345 }, (_, i) => ({ id: i }));
  const calls = [];
  const all = await fetchAllPages(async (from, to) => { calls.push([from, to]); return rows.slice(from, to + 1); }, 1000);
  assert.equal(all.length, 2345);
  assert.deepEqual(calls, [[0, 999], [1000, 1999], [2000, 2999]]);
});

test('fetchAllPages: עוצר כשעמוד מלא אחרון מחזיר ריק', async () => {
  const rows = Array.from({ length: 1000 }, (_, i) => i);
  let n = 0;
  const all = await fetchAllPages(async (from, to) => { n++; return rows.slice(from, to + 1); }, 1000);
  assert.equal(all.length, 1000);
  assert.equal(n, 2);
});

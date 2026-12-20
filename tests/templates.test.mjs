import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildTemplateSeed, DEAL_TYPES, BANKS } from '../src/templates.js';

const seed = buildTemplateSeed();
const list = (type, bank) => seed.filter((r) => r.deal_type === type && r.bank === bank);
const titles = (type, bank) => list(type, bank).map((r) => r.title);

test('there are 24 combinations of 4 deal types × 6 banks', () => {
  assert.equal(DEAL_TYPES.length, 4);
  assert.equal(BANKS.length, 6);
  assert.equal(new Set(seed.map((r) => `${r.deal_type}|${r.bank}`)).size, 24);
});

test('Leumi second-hand: standing-order date replaces debit authorization, no single-apartment affidavit', () => {
  const t = titles('יד שנייה', 'לאומי');
  assert.ok(t.includes('תאריך הוראת קבע (1/10/15)'));
  assert.ok(!t.includes('תצהיר דירה יחידה'));
  assert.ok(!t.some((x) => x.startsWith('הקמת הרשאה לחיוב')));
  assert.ok(t.includes('פתיחת חשבון צל'));
});

test('Mechir Lamishtaken: has original voucher, no appraisal', () => {
  const t = titles('מחיר למשתכן', 'הפועלים');
  assert.ok(t.includes('שובר מקורי'));
  assert.ok(!t.includes('שמאות (לבקש מעו״ד מסמכים)'));
});

test('unregistered property: pledge registry yes, registration extract no', () => {
  const t = titles('יד שנייה – נכס לא רשום', 'דיסקונט');
  assert.ok(t.includes('רשם משכונות (קונים ומוכרים)'));
  assert.ok(!t.includes('שליחת אישור רישום + נסח לאחר רישום'));
});

test('Mizrahi: municipality approval is required', () => {
  const row = list('יד שנייה', 'מזרחי טפחות').find((r) => r.title === 'אישור עירייה (אם מעבירים את כל הכספים)');
  assert.ok(row);
  assert.equal(row.optional, false);
});

test('positions run 1..n in every list and titles are unique', () => {
  for (const type of DEAL_TYPES) for (const bank of BANKS) {
    const l = list(type, bank);
    assert.deepEqual(l.map((r) => r.position), l.map((_, i) => i + 1), `${type} ${bank}`);
    assert.equal(new Set(l.map((r) => r.title)).size, l.length, `${type} ${bank}`);
  }
});

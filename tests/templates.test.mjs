import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildTemplateSeed, DEAL_TYPES, BANKS } from '../src/templates.js';

const seed = buildTemplateSeed();
const list = (type, bank) => seed.filter((r) => r.deal_type === type && r.bank === bank);
const titles = (type, bank) => list(type, bank).map((r) => r.title);

test('there are 36 combinations of 6 deal types × 6 banks', () => {
  assert.equal(DEAL_TYPES.length, 6);
  assert.equal(BANKS.length, 6);
  assert.equal(new Set(seed.map((r) => `${r.deal_type}|${r.bank}`)).size, 36);
});

test('land / self-build: RMI rights and building permit, no eligibility certificate', () => {
  const t = titles('קרקע / בנייה עצמית', 'לאומי');
  assert.ok(t.includes('אישור זכויות / הסכם חכירה רמ״י'));
  assert.ok(t.includes('היתר בנייה ותוכנית הגשה'));
  assert.ok(!t.includes('הזמנת תעודת זכאות'));
  assert.ok(!t.includes('ביטוח מבנה לפי ערך כינון'));
});

test('all-purpose loan: building insurance and renovation quote, no purchase tax', () => {
  const t = titles('הלוואה לכל מטרה', 'הפועלים');
  assert.ok(t.includes('ביטוח מבנה לפי ערך כינון'));
  assert.ok(t.includes('חוזה שיפוץ / הצעת מחיר חתומה'));
  assert.ok(!t.includes('דיווח מס רכישה'));
  assert.ok(!t.includes('כתב התחייבות / התחייבות לרישום משכנתא'));
});

test('Leumi second-hand: standing-order date replaces debit authorization, no single-apartment affidavit', () => {
  const t = titles('יד שנייה', 'לאומי');
  assert.ok(t.includes('תאריך הוראת קבע (1/10/15)'));
  assert.ok(!t.some((x) => x.startsWith('תצהיר דירה יחידה')));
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

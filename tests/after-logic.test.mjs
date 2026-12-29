import test from 'node:test';
import assert from 'node:assert/strict';
import * as A from '../src/after-logic.js';
const T = (p) => ({ id: 'x', kind: 'other', done: false, due_on: null, amount: null, owner: 'רפאל', remind_weeks: 3, ...p });

test('קבוצה: שחרור לפני נסח נקי, והשאר בקבוצה השלישית', () => {
  assert.equal(A.groupOf([T({ kind: 'clean' }), T({ kind: 'release' })]), 'release');
  assert.equal(A.groupOf([T({ kind: 'release', done: true }), T({ kind: 'clean' })]), 'clean');
  assert.equal(A.groupOf([T({ kind: 'notes' })]), 'more');
  assert.equal(A.groupOf([]), 'more');
});
test('שחרור בלי תאריך ראשון, אחר כך לפי מועד, בלי מועד בסוף', () => {
  const tasks = { a: [T({ kind: 'fee' })], b: [T({ kind: 'release', due_on: '2027-05-11' })], c: [T({ kind: 'release' })], d: [T({ kind: 'clean', due_on: '2027-01-03' })] };
  assert.deepEqual(A.sortAfter(['a', 'b', 'c', 'd'].map((id) => ({ id, name: id })), (id) => tasks[id]).map((c) => c.id), ['c', 'd', 'b', 'a']);
});
test('תזכורת 3 שבועות לפני שחרור, לשניהם', () => assert.deepEqual(A.reminderPlan(T({ kind: 'release', due_on: '2027-05-11' }), '2026-12-29'), { on: '2027-04-20', to: ['רפאל', 'אבינתן'] }));
test('תזכורת שנופלת בשישי או שבת עוברת ליום ראשון', () => assert.equal(A.reminderPlan(T({ due_on: '2027-01-01' }), '2026-12-29').on, '2027-01-03'));
test('פחות מ-3 שבועות: התזכורת יוצאת היום. מועד שעבר, בלי תאריך או בוצע: אין', () => {
  assert.equal(A.reminderPlan(T({ kind: 'release', due_on: '2027-01-13' }), '2026-12-29').on, '2026-12-29');
  for (const p of [{ due_on: '2026-12-01' }, {}, { due_on: '2027-05-11', done: true }]) assert.equal(A.reminderPlan(T(p), '2026-12-29'), null);
});
test('משימה שהיא לא שחרור: לאחראי, ואם הוא לא מהמשרד לרפאל', () => {
  assert.deepEqual(A.reminderPlan(T({ due_on: '2027-01-05', owner: 'אבינתן' }), '2026-12-29').to, ['אבינתן']);
  assert.deepEqual(A.reminderPlan(T({ due_on: '2027-01-05', owner: 'עו״ד' }), '2026-12-29').to, ['רפאל']);
});
test('הון עצמי: 3 שבועות לפני, רק לאבינתן, ומשבת מקדימים לחמישי', () => {
  assert.deepEqual(A.reminderPlan(T({ kind: 'equity', due_on: '2027-02-06', owner: 'לקוח' }), '2026-12-29'), { on: '2027-01-14', to: ['אבינתן'] });
  assert.equal(A.reminderPlan(T({ kind: 'equity', due_on: '2027-01-15' }), '2026-12-29').on, '2026-12-29');
  assert.equal(A.missingDate(T({ kind: 'equity' })), true); assert.equal(A.groupOf([T({ kind: 'equity' })]), 'more');
});
test('סכום', () => {
  assert.equal(A.parseMoney('163,873 ₪'), 163873); assert.equal(A.parseMoney('0'), null); assert.equal(A.parseMoney('-5'), null); assert.equal(A.parseMoney('אלף'), null); assert.equal(A.money(163873), '163,873 ₪');
});
test('סמארט: רק סכום זהה ומועד ידוע', () => {
  const t = T({ kind: 'release', amount: 100, due_on: '2027-01-05' });
  assert.equal(A.smartPlan(t, 100).smart, 'todo'); assert.equal(A.smartPlan(t, 60).smart, 'problem'); assert.equal(A.smartPlan({ ...t, due_on: null }, 100).smart, 'problem');
  assert.match(A.smartRequest({ name: 'משפחת דוגמה', bank: 'לאומי' }, t, 100, '2027-01-06'), /מועד 5\.1\.27[\s\S]*לא לסמן כלום/);
});
test('תשובת המחשב הנייח', () => {
  const t = T({ smart: 'asked', smart_req: 't1' });
  assert.equal(A.smartResult(t, [{ id: 't1', status: 'בטיפול' }]), null);
  assert.deepEqual(A.smartResult(t, [{ id: 't1', status: 'בוצע' }]), { smart: 'done', smart_note: null });
  assert.deepEqual(A.smartResult(t, [{ id: 't1', status: 'נכשל', note: 'לא נמצא' }]), { smart: 'problem', smart_note: 'לא נמצא' });
});
test('שורה מהבטחונות לסוג משימה', () => assert.deepEqual(['הזמנת שטרות', 'נסח נקי ממשכנתא', 'נסח טאבו', 'רישום משכנתא בטאבו'].map(A.kindOf), ['notes', 'clean', 'other', 'registration']));
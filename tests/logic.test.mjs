import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  progress, buildChecklist, sortClients, matchesSearch, dueState,
  defaultReminderText, toCsv, formatWho, isLawyerItem, signedNote,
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
  assert.equal(matchesSearch({ name: 'משפחת בן דוד' }, 'דוד  בן'), true);
  assert.equal(matchesSearch({ name: 'תורג׳מן' }, "תורג'מן"), true);
  assert.equal(matchesSearch({ name: 'לוי', bank: 'דיסקונט' }, 'דיסקונט לוי'), true);
});

test('defaultReminderText', () => {
  assert.equal(defaultReminderText('שמאות', 'משפחת לוי'), 'תזכורת: שמאות – משפחת לוי');
});

test('toCsv starts with BOM and escapes quotes', () => {
  const csv = toCsv(
    [{ id: '1', name: 'משפחת "כהן"', deal_type: 'יד שנייה', bank: 'לאומי', lawyer: '', due_date: '2026-12-22' }],
    { 1: [{ title: 'שמאות', done: false, removed: false }, { title: 'ביטוח חיים', done: true, removed: false }] },
  );
  assert.ok(csv.startsWith('﻿'));
  const [header, row] = csv.slice(1).split('\r\n');
  assert.equal(header, '"שם לקוח","סוג עסקה","בנק","עורך דין","תאריך ביצוע","אחוז","מסמכים חסרים"');
  assert.equal(row, '"משפחת ""כהן""","יד שנייה","לאומי","","22.12.26","50%","שמאות"');
});

test('formatWho uses Israel time', () => {
  assert.equal(formatWho('רפאל', '2026-12-20T12:03:00Z'), 'רפאל · 20.12 14:03');
});

import { reminderLabel, statsFor, initials, firstName, openFirst, reorder, moveId, isInsuranceItem, insTag, insWaiting } from '../src/logic.js';

test('isInsuranceItem: only life and building insurance rows', () => {
  assert.equal(isInsuranceItem({ title: 'ביטוח חיים' }), true);
  assert.equal(isInsuranceItem({ title: 'ביטוח מבנה לפי ערך כינון' }), true);
  assert.equal(isInsuranceItem({ title: 'אישורי תקינות לביטוחים ממחלקת ביטוחים' }), false);
  assert.equal(isInsuranceItem({ title: 'שמאות' }), false);
});

test('insTag: requested / needs_id / sent, nothing when done or empty', () => {
  const at = '2026-12-21T08:05:00Z'; // 10:05 Israel
  assert.deepEqual(insTag({ ins_status: 'requested', ins_by: 'רפאל', ins_at: at }, 'רפאל'), { cls: 'ins-req', text: 'ביקשת · רפאל · 21.12 10:05' });
  assert.equal(insTag({ ins_status: 'requested', ins_by: 'רפאל', ins_at: at }, 'אבינתן פרידלנדר').text, 'ביקש · רפאל · 21.12 10:05');
  assert.deepEqual(insTag({ ins_status: 'needs_id', ins_note: 'בוט מגדל – חיים' }), { cls: 'ins-id', text: 'צריך ת״ז · בוט מגדל – חיים' });
  assert.deepEqual(insTag({ ins_status: 'sent', ins_at: at, ins_note: 'מגדל + ישיר' }), { cls: 'ins-sent', text: 'לידים נשלחו · 21.12 · מגדל + ישיר' });
  assert.equal(insTag({ ins_status: 'sent', done: true, ins_at: at }), null);
  assert.equal(insTag({ ins_status: null }), null);
});

test('insWaiting: only my open requests, red first, archived clients skipped', () => {
  const clients = [{ id: 'c1', name: 'כהן' }, { id: 'c2', name: 'לוי', archived: true }];
  const items = [
    { id: 'a', client_id: 'c1', ins_status: 'requested', ins_by: 'רפאל', ins_at: '2026-12-21T08:00:00Z' },
    { id: 'b', client_id: 'c1', ins_status: 'needs_id', ins_by: 'רפאל', ins_at: '2026-12-21T09:00:00Z' },
    { id: 'c', client_id: 'c1', ins_status: 'sent', ins_by: 'רפאל' },
    { id: 'd', client_id: 'c1', ins_status: 'requested', ins_by: 'אבינתן פרידלנדר' },
    { id: 'e', client_id: 'c2', ins_status: 'requested', ins_by: 'רפאל' },
    { id: 'f', client_id: 'c1', ins_status: 'requested', ins_by: 'רפאל', done: true },
  ];
  assert.deepEqual(insWaiting(items, clients, 'רפאל').map((x) => x.item.id), ['b', 'a']);
  assert.deepEqual(insWaiting(items, clients, 'אבינתן').map((x) => x.item.id), ['d']);
});

import { canOpenSign, isNearDone, remindersToday, isSignItem, signTag } from '../src/logic.js';
const SIGN = 'תשלומים המגיעים לנו לפי חוק המכר (ליווי לאומי) / התחייבות להסבת ערבות (ליווי אחר)';

test('isSignItem: only the Leumi "תשלומים המגיעים / הסבת ערבות" row', () => {
  assert.equal(isSignItem({ title: SIGN }), true);
  assert.equal(isSignItem({ title: 'תשלומים המגיעים לנו לפי חוק המכר (ליווי לאומי)' }), true);
  assert.equal(isSignItem({ title: 'התחייבות להסבת ערבות (ליווי בנק אחר)' }), true);
  assert.equal(isSignItem({ title: 'התחייבות להמצאת ערבות' }), false);
  assert.equal(isSignItem({ title: 'הסבת ערבות – דירה מקבלן' }), false);
  assert.equal(isSignItem({ title: 'כתב התחייבות' }), false);
});

test('signTag: requested / ready / sent, nothing when done', () => {
  const at = '2026-12-21T08:05:00Z';
  assert.deepEqual(signTag({ ins_status: 'requested', ins_by: 'רפאל', ins_at: at }, 'רפאל'), { cls: 'ins-req', text: 'ביקשת · רפאל · 21.12 10:05' });
  assert.deepEqual(signTag({ ins_status: 'ready', ins_note: 'התחייבות להסבת ערבות' }), { cls: 'ins-id', text: 'טיוטה מוכנה – לשלוח ללקוחות · התחייבות להסבת ערבות' });
  assert.deepEqual(signTag({ ins_status: 'sent', ins_at: at, ins_note: 'תשלומים המגיעים' }), { cls: 'ins-sent', text: 'נשלח לחתימה · 21.12 · תשלומים המגיעים' });
  assert.equal(signTag({ ins_status: 'ready', done: true }), null);
});

test('canOpenSign: only my own sign request that was not prepared yet', () => {
  const row = { title: 'התחייבות להסבת ערבות (ליווי בנק אחר)', ins_status: 'requested', ins_by: 'רפאל' };
  assert.equal(canOpenSign(row, 'רפאל'), true);
  assert.equal(canOpenSign(row, 'אבינתן פרידלנדר'), false);
  assert.equal(canOpenSign(row, ''), false);
  assert.equal(canOpenSign({ ...row, ins_status: 'ready' }, 'רפאל'), false);
  assert.equal(canOpenSign({ ...row, done: true }, 'רפאל'), false);
  assert.equal(canOpenSign({ ...row, title: 'ביטוח חיים' }, 'רפאל'), false);
});

test('insWaiting: a ready sign draft is red (first) and marked kind=sign', () => {
  const clients = [{ id: 'c1', name: 'כהן' }];
  const items = [
    { id: 'a', client_id: 'c1', title: 'ביטוח חיים', ins_status: 'requested', ins_by: 'רפאל', ins_at: '2026-12-21T08:00:00Z' },
    { id: 'b', client_id: 'c1', title: SIGN, ins_status: 'ready', ins_by: 'רפאל', ins_at: '2026-12-21T09:00:00Z' },
    { id: 'c', client_id: 'c1', title: SIGN, ins_status: 'sent', ins_by: 'רפאל' },
  ];
  assert.deepEqual(insWaiting(items, clients, 'רפאל').map((x) => `${x.item.id}:${x.kind}`), ['b:sign', 'a:ins']);
});

test('openFirst: open items on top, done items at the bottom, original order kept inside each group', () => {
  const items = [
    { id: 'a', position: 1, done: true }, { id: 'b', position: 2, done: false },
    { id: 'c', position: 3, done: true }, { id: 'd', position: 4, done: false },
  ];
  assert.deepEqual(openFirst(items).map((i) => i.id), ['b', 'd', 'a', 'c']);
  assert.deepEqual(items.map((i) => i.id), ['a', 'b', 'c', 'd']);
});

test('reorder: moved rows share the slots they had, other rows stay, positions become 1..N', () => {
  const items = [
    { id: 'a', position: 1 }, { id: 'x', position: 2, done: true }, { id: 'b', position: 50 }, { id: 'c', position: 50 }, { id: 'd', position: 999 },
  ];
  assert.deepEqual([...reorder(items, ['d', 'a', 'b', 'c'])], [['d', 1], ['x', 2], ['a', 3], ['b', 4], ['c', 5]]);
  assert.deepEqual([...reorder(items, ['c', 'nope', 'b'])], [['a', 1], ['x', 2], ['c', 3], ['b', 4], ['d', 5]]);
});

test('moveId: up, down, top, and null at the edges', () => {
  const ids = ['a', 'b', 'c'];
  assert.deepEqual(moveId(ids, 'c', -1), ['a', 'c', 'b']);
  assert.deepEqual(moveId(ids, 'a', 1), ['b', 'a', 'c']);
  assert.deepEqual(moveId(ids, 'c', 'top'), ['c', 'a', 'b']);
  assert.equal(moveId(ids, 'a', -1), null);
  assert.equal(moveId(ids, 'a', 'top'), null);
  assert.equal(moveId(ids, 'c', 1), null);
  assert.equal(moveId(ids, 'z', 1), null);
});

// 20.12.2026 is a Sunday. 10:00 Israel = 08:00Z
const NOW = new Date('2026-12-20T08:00:00Z');

test('reminderLabel: pending today / tomorrow / weekday, sent, failed', () => {
  assert.equal(reminderLabel({ status: 'pending', recipient: 'avinatan', send_at: '2026-12-20T13:30:00Z' }, NOW), 'תזכורת לאבינתן · היום 15:30');
  assert.equal(reminderLabel({ status: 'queued', recipient: 'rafael', send_at: '2026-12-21T07:00:00Z' }, NOW), 'תזכורת לרפאל · מחר 09:00');
  assert.equal(reminderLabel({ status: 'pending', recipient: 'avinatan', send_at: '2026-12-24T07:00:00Z' }, NOW), 'תזכורת לאבינתן · חמישי 09:00');
  assert.equal(reminderLabel({ status: 'pending', recipient: 'avinatan', send_at: '2027-01-05T07:00:00Z' }, NOW), 'תזכורת לאבינתן · 05.01 09:00');
  assert.equal(reminderLabel({ status: 'sent', recipient: 'rafael', send_at: '2026-12-19T07:00:00Z' }, NOW), 'נשלחה לרפאל');
  assert.equal(reminderLabel({ status: 'failed', recipient: 'rafael', send_at: '2026-12-19T07:00:00Z' }, NOW), 'לא נשלחה – בדקו');
});

test('statsFor counts active clients, near completion (≥80%, not complete) and today reminders', () => {
  const clients = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd', archived: true }];
  const items = [
    ...mk(10, (i) => ({ client_id: 'a', done: i < 8 })),
    ...mk(10, (i) => ({ client_id: 'b', done: i < 3 })),
    ...mk(2, () => ({ client_id: 'c', done: true })),
    ...mk(2, () => ({ client_id: 'd', done: false })),
  ];
  const reminders = [
    { status: 'pending', send_at: '2026-12-20T20:00:00Z' },
    { status: 'queued', send_at: '2026-12-20T06:00:00Z' },
    { status: 'cancelled', send_at: '2026-12-20T09:00:00Z' },
    { status: 'pending', send_at: '2026-12-20T22:30:00Z' },
  ];
  assert.deepEqual(statsFor(clients, items, reminders, NOW), { active: 3, nearDone: 1, remindersToday: 2 });
});

test('initials and firstName', () => {
  assert.equal(initials('אבינתן פרידלנדר'), 'אפ');
  assert.equal(initials('רפאל'), 'ר');
  assert.equal(firstName('אבינתן פרידלנדר'), 'אבינתן');
});

// ===== מיון לפי תאריך ביצוע והתקדמות (בקשת אבינתן 20.12.2026) =====
const sc = [
  { id: 'a', name: 'א', due_date: '2026-12-30' },
  { id: 'b', name: 'ב', due_date: null },
  { id: 'c', name: 'ג', due_date: '2026-12-22' },
  { id: 'd', name: 'ד', due_date: '2026-12-22' },
];
const sp = { a: { percent: 80, complete: false }, b: { percent: 20, complete: false }, c: { percent: 100, complete: true }, d: { percent: 50, complete: false } };

test('sort by due puts earliest first and empty last', () => {
  assert.deepEqual(sortClients(sc, sp, 'due').map((c) => c.id), ['c', 'd', 'a', 'b']);
});
test('sort by progress desc', () => {
  assert.deepEqual(sortClients(sc, sp, 'progress-desc').map((c) => c.id), ['c', 'a', 'd', 'b']);
});
test('sort by progress asc', () => {
  assert.deepEqual(sortClients(sc, sp, 'progress-asc').map((c) => c.id), ['b', 'd', 'a', 'c']);
});
test('default mode unchanged (lowest first, completed last)', () => {
  assert.deepEqual(sortClients(sc, sp).map((c) => c.id), ['b', 'd', 'a', 'c']);
  assert.deepEqual(sortClients(sc, sp, 'default').map((c) => c.id), ['b', 'd', 'a', 'c']);
});
test('dueState: overdue / soon / later', () => {
  const today = new Date(2026, 11, 20);
  assert.equal(dueState('2026-12-19', today), 'late');
  assert.equal(dueState('2026-12-20', today), 'soon');
  assert.equal(dueState('2026-12-23', today), 'soon');
  assert.equal(dueState('2027-01-10', today), 'later');
  assert.equal(dueState(null, today), '');
});

import { approvalState, OWNERS } from '../src/logic.js';

test('approvalState: late / soon (10 days or less) / later / empty', () => {
  const today = new Date(2026, 11, 21);
  assert.equal(approvalState('2026-12-20', today), 'late');
  assert.equal(approvalState('2026-12-21', today), 'soon');
  assert.equal(approvalState('2026-12-31', today), 'soon');
  assert.equal(approvalState('2027-01-01', today), 'later');
  assert.equal(approvalState(null, today), '');
});

test('OWNERS: the seven people/sides, Rafael instead of "office"', () => {
  assert.deepEqual(OWNERS, ['לקוח', 'עו״ד', 'קבלן', 'רמ״י', 'בנקאי', 'רפאל', 'אבינתן']);
});

test('איך חותמים: only affidavit / notary power of attorney, only Discount and Mizrahi', () => {
  const d = { bank: 'דיסקונט' }, m = { bank: 'מזרחי טפחות' };
  assert.equal(isLawyerItem({ title: 'תצהיר דירה יחידה' }, d), true);
  assert.equal(isLawyerItem({ title: 'ייפוי כוח נוטריוני / בלתי חוזר + אימות' }, m), true);
  assert.equal(isLawyerItem({ title: 'ייפוי כוח בלתי חוזר' }, d), false); // דיסקונט: בלי עורך דין (R73)
  assert.equal(isLawyerItem({ title: 'ייפוי כוח בלתי חוזר' }, m), true);
  assert.equal(isLawyerItem({ title: 'ייפוי כוח בלתי חוזר' }, { bank: 'לאומי' }), false);
  assert.equal(isLawyerItem({ title: 'תצהיר דירה יחידה' }, { bank: 'לאומי' }), false);
  assert.equal(isLawyerItem({ title: 'תצהיר תמיכה – מימון מעל 50%' }, d), false);
});

test('signedNote keeps the old note and replaces a previous choice', () => {
  assert.equal(signedNote(null, 'branch'), 'ייחתם בסניף מול עו״ד');
  const a = signedNote('21.12: לבקש צילום', 'branch');
  assert.equal(a, 'ייחתם בסניף מול עו״ד | 21.12: לבקש צילום');
  assert.equal(signedNote(a, 'client'), 'נחתם אצל עו״ד של הלקוח | 21.12: לבקש צילום');
  assert.equal(signedNote('א'.repeat(300), 'client').length, 300);
});

test('isNearDone: 80% and up, not finished', () => {
  const p = (percent, complete = false) => ({ percent, complete });
  assert.deepEqual([p(79), p(80), p(99), p(100, true), p(null)].map(isNearDone), [false, true, true, false, false]);
});
test('remindersToday: only unsent ones of today (Israel time), by hour', () => {
  const now = new Date('2026-12-29T10:00:00Z');
  const r = (id, send_at, status = 'pending') => ({ id, send_at, status });
  const list = [r('late', '2026-12-29T15:00:00Z'), r('early', '2026-12-29T09:07:04.838215+00:00', 'queued'), r('sent', '2026-12-29T08:00:00Z', 'sent'), r('tomorrow', '2026-12-29T22:30:00Z')];
  assert.deepEqual(remindersToday(list, now).map((x) => x.id), ['early', 'late']);
});

test('sort by approval: least time left first (expired too), empty last', () => {
  const list = [{ id: 'a', name: 'א', approval_until: '2027-01-14' }, { id: 'b', name: 'ב', approval_until: null }, { id: 'c', name: 'ג', approval_until: '2026-12-11' }, { id: 'd', name: 'ד', approval_until: '2027-01-06' }];
  assert.deepEqual(sortClients(list, {}, 'approval').map((c) => c.id), ['c', 'd', 'a', 'b']);
});

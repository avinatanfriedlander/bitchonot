import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as K from '../src/control-logic.js';

const row = (name, claude, stage, prio = '', mgr = 'א- אבינתן', exec = '') => ({ a: [name, claude, stage, 'יד שנייה', 'הערה', prio, mgr, 'ב- רוחמי'], b: ['', exec, '', '', '', '', '', '', ''] });
function data(rows, extra = {}) {
  return { a: rows.map((r) => r.a), b: rows.map((r) => r.b), pending: [], requests: [], system: [], messages: [], hides: [], meetings: [], layout: 2, ...extra };
}

test('normalize(): old gateway – no ID number in the page, fields in the right place, date not editable', () => {
  const old = { a: [['כהן', '', 'א - בטחונות', 'יד שנייה', '', '', 'ב- רפאל', '000000018']], b: [['5.1.27', 'בנקים', 'הוגש', 'לאומי', 'מגדל', 'עדכון', '1.12.26', '', '']], pending: [], hides: [] };
  const d = K.normalize(old), c = K.clients(d)[0];
  assert.ok(!JSON.stringify(d.a).includes('000000018'));
  assert.deepEqual([c.op, c.expiry, c.submitted, c.bankClosed, c.insurance, c.claudeDocs, c.mortgageExec], ['', '5.1.27', 'הוגש', 'לאומי', 'מגדל', 'עדכון', '1.12.26']);
  assert.equal(K.canEditExec(d), false);
  assert.equal(K.isLate(c, new Date(2026, 11, 20)), true);
});

test('stations: every stage in the sheet list has a station, unknown stage does not disappear', () => {
  const ids = ['ד - הקמה', 'יז - יש להקים', 'ה - איסוף', 'ו - מעבר', 'ז - הגשה', 'ח - התקבל', 'ט - חוזה', 'יא - פגישה', 'יח - תואמה', 'יב - התחלה', 'יט - הלוואת קבלן', 'ב - משא ומתן', 'א - בטחונות', 'שמאות', 'ג - בחינה', 'י - בוצע', 'יד - לאחר ביצוע', 'כ - פולואפ', 'משהו אחר'].map((s) => K.stationOf(s).id);
  assert.deepEqual(ids, [1, 1, 2, 2, 3, 3, 4, 5, 5, 6, 6, 7, 8, 8, 9, 10, 11, 'shelf', 'none']);
});

test('hasOwner(): "ממתינים" is not a person', () => {
  assert.equal(K.hasOwner({ mgr: 'רפאל' }), true);
  for (const mgr of ['', 'ממתינים', 'משימות כלליות']) assert.equal(K.hasOwner({ mgr }), false);
});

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

test('waitingParts(): urgent client without an owner shows for both people', () => {
  const d = data([row('א', '', 'א - בטחונות', 'דחוף', ''), row('ב', '', 'א - בטחונות', 'דחוף', 'ג- ממתינים')]);
  for (const me of ['אבינתן', 'רפאל']) assert.deepEqual(K.waitingParts(d, me).urgent.map((c) => c.name), ['א', 'ב']);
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

// ===== "היום שלי" (R72) =====
const NOW = new Date(2026, 11, 28, 14, 0);
const due = (text, createdAt = '2026-12-28 10:00:00', id = 'x', hides = []) => { const d = K.dueOf({ id, text, createdAt }, hides, NOW); return d && `${K.toInputDate(d.at)} ${d.time} ${K.dayGroup(d, NOW)} ${K.dueLabel(d, NOW)}`; };

test('dueOf(): takes a clear appointment or a payment deadline', () => {
  assert.equal(due('חתימות: רביעי 30.12, 11:00, בזום'), '2026-12-30 11:00 week 30.12 11:00');
  assert.equal(due('לפני החתימות (שלישי 29.12, 10:00): האישור היה שמור עד 26.12'), '2026-12-29 10:00 week מחר 10:00');
  assert.equal(due('חותמים היום 15:00'), '2026-12-28 15:00 today היום 15:00');
  assert.equal(due('דרישת תשלום, 2,000 ₪ עד 31.12.2026. ריביות עד 15.01.2027'), '2026-12-31  week עד 31.12');
  assert.equal(due('תשלום 2 לקבלן, 173,000 ₪, עד 03.01.2027'), '2027-01-03  week עד 3.1');
  assert.equal(due('יש פעימה של 236,000 ₪ ב-1.1.2027 (הוזכר גם 15.1)'), '2027-01-01  week עד 1.1');
});

test('dueOf(): validity dates, mail dates and amounts are not a deadline', () => {
  for (const s of ['בתוקף עד 20.01.2027', 'במייל מהיום 09:40 צורף קובץ', 'חתם 28.12 15:04', 'ב-15.01.2028 יירדו 407,000 ₪', '17 תשלומים עד 10.05.2028', 'חתמה היום ב-16:33 על 7/10', 'ביצע היום 1,600,000 ₪']) assert.equal(due(s), null, s);
});

test('dueOf(): a past meeting moves aside, a past payment stays on top', () => {
  assert.equal(due('זום למחר (שלישי 22.12) 09:00', '2026-12-21 08:00:00'), '2026-12-22 09:00 stale עבר 22.12');
  assert.equal(due('לשלוח עד יום ראשון 20.12 בבוקר', '2026-12-17 08:00:00'), '2026-12-20  today עבר 20.12');
  assert.equal(due('חסר טלפון', '2026-12-28 10:00:00', 'mtg-remphone-a-b-20261229T1000-c'), '2026-12-29 10:00 week מחר 10:00');
  assert.equal(due('שישי 1.1', '2026-12-28 10:00:00'), '2027-01-01  week 1.1');
});

test('dueOf(): a date the user set wins', () => {
  assert.equal(due('זום (שלישי 22.12) 09:00', '2026-12-21 08:00:00', 'x', ['due|x|2026-12-28', 'due|xy|2027-02-01']), '2026-12-28  today היום');
});

test('dayRows(): undated task that says urgent goes first in its group', () => {
  const p = (id, text) => ({ id, owner: 'רפאל', kind: 'task', text, createdAt: '2026-12-28 1' + id + ':00:00' });
  const rows = K.dayRows(data([], { pending: [p(0, 'לבדוק'), p(1, 'דחוף, לפני שהטופס יוצא')] }), 'רפאל', {}, [], NOW);
  assert.deepEqual(rows.map((r) => [r.key, r.group, r.label]), [['p:1', 'none', 'דחוף'], ['p:0', 'none', '']]);
});

test('dayRows(): nothing is lost, one row per client, nearest hour first', () => {
  const d = data([row('כהן', '⏸️', 'א - בטחונות', 'דחוף', 'א- אבינתן', '1.12.26')], { pending: [
    { id: 'a', owner: 'אבינתן', kind: 'task', client: 'משפחת לוי', text: 'לוי – לבדוק', createdAt: '2026-12-27 10:00:00' },
    { id: 'b', owner: 'אבינתן', kind: 'question', text: 'חותמים היום 15:00', createdAt: '2026-12-28 10:00:00' },
    { id: 'c', owner: 'אבינתן', kind: 'question', text: 'זום (שלישי 22.12) 09:00', createdAt: '2026-12-21 10:00:00' }] });
  const rows = K.dayRows(d, 'אבינתן', {}, [{ key: 'i:1', red: true, name: 'שמש', text: 'ביטוח' }], NOW);
  assert.deepEqual(rows.filter((r) => r.group === 'today').map((r) => r.key), ['p:b', 'i:1', 'c:2']);
  assert.equal(rows.length, 5);
  assert.equal(rows.find((r) => r.key === 'p:a').text, 'לבדוק');
  assert.equal(rows.find((r) => r.key === 'p:c').group, 'stale');
});

test('one execution date: the collateral board wins over the sheet', () => {
  const d = data([row('א', '', 'א - בטחונות', '', 'א- אבינתן', '1.12.26'), row('ב', '', 'א - בטחונות', '', 'א- אבינתן', '1.12.26')], { boardDue: { 'א': { on: '2027-01-15', id: 'x' } } });
  const [a, b] = K.clients(d), now = new Date(2026, 11, 29);
  assert.deepEqual([a.dueRaw, a.boardId, K.isLate(a, now)], ['15.1.27', 'x', false]);
  assert.deepEqual([b.dueRaw, b.boardId, K.isLate(b, now)], ['1.12.26', '', true]);
});

test('one name per client: other names of a linked client show the sheet name', () => {
  const d = data([row('משפחת א', '', 'א - בטחונות', '', 'א- אבינתן')], { alias: { 'דן ורות א': 'משפחת א' }, pending: [{ id: 'q', owner: 'אבינתן', kind: 'question', client: 'דן ורות א', text: 'לבדוק', createdAt: '2026-12-28T08:00:00' }, { id: 'z', owner: 'אבינתן', kind: 'question', client: 'אחר', text: 'לבדוק', createdAt: '2026-12-28T08:00:00' }] });
  const rows = K.dayRows(d, 'אבינתן', {}, [{ key: 'i:1', red: true, name: 'דן ורות א', text: 'ביטוח' }], new Date(2026, 11, 29));
  const at = (k) => rows.find((r) => r.key === k).name;
  assert.deepEqual([at('p:q'), at('p:z'), at('i:1')], ['משפחת א', 'אחר', 'משפחת א']);
  assert.equal(K.nameOf(null, ' א '), 'א');
});

test('collateral board: only clients in the collateral stage, nobody vanishes by mistake', () => {
  const p = (...s) => K.boardPlace(s);
  assert.deepEqual([p('א - בטחונות'), p('ג - בחינה'), p('ב - משא ומתן'), p('ז - הגשה לאישור עקרוני'), p('כ - פולואפ')], ['on', 'on', 'off', 'off', 'off']);
  assert.deepEqual([p('י - בוצע'), p('יד - משימות לאחר ביצוע'), p(), p('שלב לא מוכר')], ['done', 'done', 'missing', 'missing']);
  assert.equal(p('ב - משא ומתן', 'א - בטחונות'), 'on');
});

test('a task written with another form of the name finds the one sheet client, and never guesses', () => {
  const names = ['משפחת ארזי', 'נועם ואדל ברקאי', 'דנה ומיכל שדה', 'יואב שדה', 'תמיר דביר - הלוואת קבלן', 'משפחת דוד'];
  const m = (n) => K.matchName(n, names);
  assert.equal(m('גיל ורותי ארזי'), 'משפחת ארזי');
  assert.equal(m('חתימות ברקאי'), 'נועם ואדל ברקאי');
  assert.equal(m('אדל ברקאי'), 'נועם ואדל ברקאי');
  assert.equal(m('תמיר ויעל דביר'), 'תמיר דביר - הלוואת קבלן');
  assert.equal(m('חתימות שדה'), '');
  assert.equal(m('דוד ולאה גפן'), '');
  assert.equal(m('לקוח חדש'), '');
  assert.equal(m('יואב שדה'), '');
});

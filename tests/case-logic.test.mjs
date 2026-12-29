import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../src/case-logic.js';
import * as K from '../src/control-logic.js';

const now = new Date(2026, 11, 27);
const doc = (id, title, status = 'ok', person = 'דוד', removed = false) => ({ id, title, status, person, removed });

test('renewal reopens only documents that go stale', () => {
  const current = [doc('a', '3 תלושי שכר אחרונים'), doc('b', 'תעודת זהות – שני צדדים וספח'), doc('c', 'עובר ושב 3 חודשים אחרונים (כל חשבון, PDF)', 'missing')];
  assert.deepEqual(C.requestedDocs({ kinds: ['renew'], current }, now), { add: [], reopen: ['a'] });
});
test('renewal without a list adds the basic documents', () => {
  assert.equal(C.requestedDocs({ kinds: ['renew'] }, now).add.length, 4);
});
test('eligibility documents that are already fine stay fine, removed ones come back', () => {
  const r = C.requestedDocs({ kinds: ['eligibility'], current: [doc('a', 'תעודת נישואין', 'ok', ''), doc('b', 'תצהיר אחים', 'missing', '', true)] }, now);
  assert.equal(r.add.length, 3); assert.deepEqual(r.reopen, ['b']);
});
test('links: exact unique name only, manual link wins', () => {
  const list = [{ id: '1', name: 'משפחת א' }, { id: '2', name: 'משפחת ב' }, { id: '3', name: 'משפחת ב' }];
  assert.equal(C.linksOf('משפחת א', null, list, []).intake.id, '1');
  assert.equal(C.linksOf('משפחת ב', null, list, []).intake, null);
  assert.equal(C.linksOf('משפחת ב', { intake_client_id: '3' }, list, []).intake.id, '3');
});
test('starts soon: up to a month ahead', () => {
  assert.equal(C.startsSoon({ start_date: '2027-01-27' }, now), true);
  assert.equal(C.startsSoon({ start_date: '2027-01-28' }, now), false);
  assert.equal(C.startsSoon({ start_date: '2026-12-26' }, now), false);
});
test('next stage follows the process and never offers "not relevant"', () => {
  const list = ['ה - איסוף מסמכים', 'ז - הגשה לאישור עקרוני', 'ב - משא ומתן', 'א - בטחונות', 'ג - בחינה', 'י - בוצע', 'יד - ת לא רלוונטי', 'יב - ממתינים להתחלת תהליך משכנתא', 'יד - משימות לאחר ביצוע'];
  assert.equal(K.nextStage('ה - איסוף מסמכים', list), 'ז - הגשה לאישור עקרוני');
  assert.equal(K.nextStage('יב - ממתינים להתחלת תהליך משכנתא', list), 'ב - משא ומתן');
  assert.equal(K.nextStage('י - בוצע', list), 'יד - משימות לאחר ביצוע');
  assert.equal(K.nextStage('כ - פולואפ', list), '');
});
test('a renamed client is offered only by a shared word', () => {
  const files = [{ sheet_name: 'משפחת כהן' }, { sheet_name: 'משפחת לוי' }];
  assert.deepEqual(C.renamedFrom('כהן דוד', files, ['כהן דוד']), [files[0]]);
  assert.deepEqual(C.renamedFrom('משפחת דוד', files, ['משפחת דוד']), []);
  assert.deepEqual(C.renamedFrom('כהן דוד', files, []), []);
});
test('contract reminder is a month and a half before, or empty when passed', () => {
  assert.equal(C.remindDate('2027-12-20', now), '2027-11-05');
  assert.equal(C.remindDate('2027-03-31', now), '2027-02-13');
  assert.equal(C.remindDate('2027-01-01', now), '');
  assert.equal(C.remindDate('', now), '');
});
test('contract signing: 3 days before, Friday and Saturday move back to Thursday', () => {
  assert.equal(C.signRemind('2027-01-07'), '2027-01-04');
  assert.equal(C.signRemind('2027-01-11'), '2027-01-07');
  assert.equal(C.signRemind('2027-01-12'), '2027-01-07');
  assert.equal(C.signRemind(''), '');
  const on = (contract_date) => C.signsSoon({ contract_date }, now);
  assert.equal(on('2026-12-30'), true); assert.equal(on('2026-12-27'), true);
  assert.equal(on('2026-12-31'), false); assert.equal(on('2026-12-26'), false); assert.equal(on(null), false);
});
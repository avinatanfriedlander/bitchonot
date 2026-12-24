import { test } from 'node:test';
import assert from 'node:assert/strict';
import { missingMessage, shortMessage, whatsappUrl } from '../src/logic.js';

const now = new Date('2026-12-21T10:00:00Z');

test('missingMessage lists only open active items, numbered, with the date', () => {
  const items = [
    { title: 'אישור זכויות', done: false, removed: false },
    { title: 'ביטוח מבנה', done: true, removed: false },
    { title: 'נסח טאבו', done: false, removed: true },
    { title: 'שמאות', done: false, removed: false, optional: true },
  ];
  assert.equal(missingMessage('משפחת דוגמה', items, now),
    'משפחת דוגמה – ביטחונות שעוד חסרים (2):\n1. אישור זכויות\n2. שמאות (לפי הצורך)\n\nנכון ל-21.12.2026');
});

test('missingMessage when nothing is missing says everything arrived', () => {
  assert.equal(missingMessage('משפחת ניסיון', [{ title: 'א', done: true, removed: false }], now),
    'משפחת ניסיון – כל הביטחונות התקבלו.\n\nנכון ל-21.12.2026');
});

test('shortMessage groups contractor/seller documents and vouchers into one line each', () => {
  const items = ['ביטוח חיים', 'ביטוח מבנה לפי ערך כינון', 'כתב התחייבות', 'בקשה לרישום הערת אזהרה לטובת הבנק', 'שובר לתשלום הבא', 'שוברים ששולמו', 'ספח פתוח – יהודה', 'מכירת הדירות או ביטול 2 המשכונות']
    .map((title, position) => ({ title, position, done: false, removed: false }));
  items.push({ title: 'מסמך אחר', owner: 'קבלן', position: 9 }, { title: 'שמאות', position: 10, done: true }, { title: 'תאריך חיוב', position: 11, removed: true });
  assert.equal(shortMessage({ name: 'משפחת דוגמה', bank: 'לאומי' }, items, now),
    'משפחת דוגמה – חסר (21.12):\n• ביטוחים\n• ביטחונות\n• שוברים\n• ספח פתוח – יהודה\n• מכירת הדירות או ביטול 2 המשכונות\n\nאין זכאות');
});

test('shortMessage skips fees and registry checks, and joins the originals into one line', () => {
  const client = { name: 'משפחת ניסיון', bank: 'מזרחי טפחות' };
  const fees = ['דמי פתיחת תיק / משכון / עיון', 'רשם המשכונות – משכון (185 ₪) + דף עיון (12 ₪)'].map((title, position) => ({ title, position }));
  const rest = ['לוודא שהמקור הגיע לבנק – ייפוי כוח בלתי חוזר', 'לוודא שהמקור הגיע לבנק – כתב התחייבות', 'לוודא שהמקור הגיע לבנק – תצהיר דירה', 'מכירת הדירות או ביטול 2 המשכונות']
    .map((title, i) => ({ title, position: i + 2 }));
  assert.equal(shortMessage(client, [...fees, ...rest], now),
    'משפחת ניסיון – חסר (21.12):\n• ייפוי כוח בלתי חוזר + תצהיר דירה – לוודא שהמקור הגיע לבנק\n• ביטחונות\n• מכירת הדירות או ביטול 2 המשכונות');
  assert.equal(shortMessage(client, fees, now), 'משפחת ניסיון – נשארו רק אגרות ומשימות של המשרד (21.12).');
});

test('shortMessage shows what is signed at the branch instead of the lawyer task', () => {
  const client = { name: 'משפחת ניסיון', bank: 'דיסקונט' };
  const items = [{ title: 'שמאות', position: 0 }, { title: 'לדאוג שעורך דין יגיע לסניף', position: 1 },
    { title: 'ייפוי כוח בלתי חוזר', position: 2, done: true, note: 'חותמים בסניף' }, { title: 'הודעת משכון', position: 3 }];
  assert.equal(shortMessage(client, items, now), 'משפחת ניסיון – חסר (21.12):\n• שמאות\n• הודעת משכון\n• ייפוי כוח בלתי חוזר – חותמים בסניף');
});
test('shortMessage when nothing is missing', () => {
  assert.equal(shortMessage({ name: 'משפחת ניסיון', bank: 'לאומי' }, [{ title: 'א', done: true }], now), 'משפחת ניסיון – הכול התקבל (21.12).');
});

test('whatsappUrl opens WhatsApp with the text and no fixed recipient', () => {
  assert.equal(whatsappUrl('שלום & 1\n2'), 'https://wa.me/?text=' + encodeURIComponent('שלום & 1\n2'));
});

test('client screen has both WhatsApp links built from the active items', async () => {
  const { readFile } = await import('node:fs/promises');
  const ui = await readFile(new URL('../src/ui.js', import.meta.url), 'utf8');
  assert.match(ui, /<a class="link wa" href="\$\{esc\(L\.whatsappUrl\(L\.missingMessage\(c\.name, active\)\)\)\}" target="_blank"/);
  assert.match(ui, /<a class="link wa" href="\$\{esc\(L\.whatsappUrl\(L\.shortMessage\(c, active\)\)\)\}" target="_blank"/);
});

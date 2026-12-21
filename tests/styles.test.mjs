import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
const ui = readFileSync(new URL('../src/ui.js', import.meta.url), 'utf8');

// הבלוק של הטלפון: מ-@media (max-width: 899px) עד ה-@media הבא.
const phone = css.slice(css.indexOf('@media (max-width: 899px)'), css.indexOf('@media (min-width: 900px)'));

// באייפון, חלון fixed שגולל בתוך דף נעול לא גלל (פעמיים תיקנו וזה לא עזר).
// לכן בטלפון לקוח פתוח מוצג בדף הרגיל, והדף עצמו גולל – כמו כל אתר.
test('בטלפון לקוח פתוח מסתיר את רשימת הלקוחות, והצ׳קליסט מוצג בדף עצמו', () => {
  assert.match(phone, /body\.detail-open \.cards[^{]*\{[^}]*display:\s*none/);
  const rule = phone.match(/body\.detail-open \.detail \{([^}]*)\}/);
  assert.ok(rule, 'חסר הכלל של פרטי הלקוח בטלפון');
  assert.match(rule[1], /display:\s*block/);
  assert.doesNotMatch(rule[1], /position:\s*fixed/);
  assert.doesNotMatch(rule[1], /overflow/);
});

test('בטלפון הדף לא ננעל כשלקוח פתוח', () => {
  assert.doesNotMatch(phone, /body\.detail-open \{[^}]*overflow:\s*hidden/);
});

test('פתיחת לקוח מעלה לראש הדף, וחזרה מחזירה למקום ברשימה', () => {
  assert.match(ui, /case 'select':[^\n]*S\.listY = scrollY/);
  assert.match(ui, /case 'select':[^\n]*scrollTo\(0, 0\)/);
  assert.match(ui, /case 'back':[^\n]*scrollTo\(0, S\.listY/);
});

test('קובץ העיצוב נטען עם מספר גרסה, כדי שהטלפון לא יציג גרסה ישנה', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /href="styles\.css\?v=6"/);
  assert.match(html, /href="control\.css\?v=\d+"/);
});

test('ה-service worker תמיד בודק מול השרת אם יש גרסה חדשה', () => {
  const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  assert.match(sw, /cache:\s*'no-cache'/);
});

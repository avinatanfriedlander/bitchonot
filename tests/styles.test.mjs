import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');

// הבלוק של הטלפון: מ-@media (max-width: 899px) עד ה-@media הבא.
const phone = css.slice(css.indexOf('@media (max-width: 899px)'), css.indexOf('@media (min-width: 900px)'));

test('בטלפון פרטי הלקוח נמתחים לגובה המסך, כדי שאפשר יהיה לגלול בצ׳קליסט', () => {
  // ‎.detail מקבל align-self: start בשביל המחשב. בדפדפנים חדשים זה חל גם על חלון במיקום fixed,
  // והחלון גדל לגובה כל הרשימה במקום לגובה המסך – ואז אין גלילה (הדף מאחוריו נעול).
  const rule = phone.match(/body\.detail-open \.detail \{([^}]*)\}/);
  assert.ok(rule, 'חסר הכלל של פרטי הלקוח בטלפון');
  assert.match(rule[1], /align-self:\s*stretch/);
});

test('בטלפון לחלון פרטי הלקוח יש גובה קבוע של המסך – לא תלוי בהתנהגות של הדפדפן', () => {
  const rule = phone.match(/body\.detail-open \.detail \{([^}]*)\}/)[1];
  assert.match(rule, /height:\s*100vh/);
  assert.match(rule, /height:\s*100dvh/);
});

test('קובץ העיצוב נטען עם מספר גרסה, כדי שהטלפון לא יציג גרסה ישנה', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /href="styles\.css\?v=\d+"/);
  assert.match(html, /href="control\.css\?v=\d+"/);
});

test('ה-service worker תמיד בודק מול השרת אם יש גרסה חדשה', () => {
  const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  assert.match(sw, /cache:\s*'no-cache'/);
});

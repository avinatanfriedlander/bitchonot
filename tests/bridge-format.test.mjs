// בודק את הפורמט של קובץ התור שהגשר כותב, דרך bridge.ps1 -SelfTest.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../bridge/bridge.ps1', import.meta.url));
const run = () => JSON.parse(execFileSync('powershell.exe',
  ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, '-SelfTest'], { encoding: 'utf8' }));

test('שם הקובץ: שעון ישראל, בלי תווים אסורים', () => {
  const { name } = run();
  assert.equal(name, '20261220-220000 - לוח בטחונות - משפחת -כהן--לוי.md');
  assert.doesNotMatch(name, /["/\\:*?<>|]/);
});

test('תוכן הקובץ: צ׳אט פרטי, בדיקה פרטית, ושורת --- בטקסט מוחלפת', () => {
  const { content } = run();
  assert.equal(content, 'chat: אבינתן פרידלנדר\ncheck: private\n---\nתזכורת: שובר מקורי – משפחת "כהן"/לוי\n—\nשורה אחרונה\n');
  assert.equal(content.split('\n').filter((l) => l === '---').length, 1);
});

test('תזכורת שנייה באותו סבב מקבלת שנייה נוספת בשם', () => {
  const { second } = run();
  assert.match(second, /^20261220-220001 - /);
});

test('תשובה ריקה מהשרת = אפס תזכורות; שתי תזכורות = שתיים', () => {
  const { emptyCount, twoCount, twoFirst } = run();
  assert.equal(emptyCount, 0);
  assert.equal(twoCount, 2);
  assert.equal(twoFirst, 'a');
});

// בונה את קבצי השער לתיקייה gateway/build, משם עושים clasp push.
// Code.js מגיע מלוח הבקרה הקיים (לא מעתיקים אותו לגיט – הוא נשאר במקור אחד).
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const REQ = 'function requireUser_() {';
const GET = 'function doGet(';

export function transformCode(src) {
  if (src.split(REQ).length !== 2) throw new Error('לא נמצא requireUser_ אחד בדיוק ב-Code.js');
  if (src.split(GET).length !== 2) throw new Error('לא נמצא doGet אחד בדיוק ב-Code.js');
  return src.replace(REQ, REQ + '\n  if (API_USER_) return API_USER_;').replace(GET, 'function doGet_app_(');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const here = (p) => fileURLToPath(new URL(p, import.meta.url));
  mkdirSync(here('./build'), { recursive: true });
  writeFileSync(here('./build/Code.js'), transformCode(readFileSync(here('../../לוח-בקרה/אפליקציה/Code.js'), 'utf8')));
  copyFileSync(here('./Api.js'), here('./build/Api.js'));
  copyFileSync(here('./appsscript.json'), here('./build/appsscript.json'));
  copyFileSync(here('./.clasp.json'), here('./build/.clasp.json'));
  console.log('השער נבנה ב-gateway/build');
}

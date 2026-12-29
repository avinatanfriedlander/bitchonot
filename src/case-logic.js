// הכרטיס של התיק (PRD R50–R56): חישובים בלי מסך ובלי רשת.
import { BANKS } from './templates.js';
import { PROPERTY, ELIGIBILITY, personDocs } from './intake-logic.js';

export const CASE_BANKS = [...BANKS, 'מסד'];
// הבנקים שכבר הוגשו אליהם בקשות דרך סמארט. בנק אחר – מגישים ידנית ומסמנים.
export const SMART_BANKS = ['לאומי', 'דיסקונט', 'הפועלים'];
export const canSmart = (bank) => SMART_BANKS.includes(bank);
export const STAGES = { approval: 'הגשה לאישור עקרוני', negotiation: 'משא ומתן' };
export const STATUS = { selected: 'נבחר', requested: 'מחכה לקלוד', ready: 'מוכן, מחכה לך', submitted: 'הוגש', failed: 'נתקע' };

const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
// שם זהה בדיוק, ורק כשיש אחד כזה. אחרת בוחרים ביד.
function byName(list, name) { const hit = list.filter((x) => clean(x.name) === clean(name)); return hit.length === 1 ? hit[0] : null; }
export function linksOf(name, file, intakes, boards) {
  const intake = intakes.find((x) => x.id === file?.intake_client_id) || byName(intakes, name);
  const board = boards.find((x) => x.id === file?.board_client_id) || boards.find((x) => x.id === intake?.board_client_id) || byName(boards, name);
  return { intake: intake || null, board: board || null };
}

// שמות דומים: יש להם לפחות מילה אחת משותפת (לא "משפחת")
const words = (s) => clean(s).split(/[\s\-–,()/]+/).filter((w) => w.length > 1 && w !== 'משפחת');
export const similar = (a, b) => { const w = words(b); return words(a).some((x) => w.includes(x)); };
// השם שונה בגיליון: כרטיסים ששמם כבר לא קיים שם, ודומים לשם של התיק הזה
export const renamedFrom = (name, files, sheetNames) => (sheetNames.length ? files.filter((f) => !sheetNames.includes(f.sheet_name) && similar(f.sheet_name, name)) : []);

const utc = (s) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
export function daysUntil(date, now = new Date()) {
  return date ? Math.round((utc(date) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / 864e5) : null;
}
// תזכורת על החוזה: חודש וחצי לפני (חודש אחורה ועוד 15 יום). כבר עבר – ריק.
export function remindDate(contract, now = new Date()) {
  if (!/^20\d\d-\d\d-\d\d$/.test(contract || '')) return '';
  const [y, m, d] = contract.split('-').map(Number), last = new Date(Date.UTC(y, m - 1, 0)).getUTCDate();
  const iso = new Date(Date.UTC(y, m - 2, Math.min(d, last) - 15)).toISOString().slice(0, 10);
  return daysUntil(iso, now) < 0 ? '' : iso;
}
// חתימת חוזה (PRD R80): תזכורת 3 ימים לפני. נפלה על שישי או שבת – ביום חמישי שלפני.
export function signRemind(contract) {
  if (!/^20\d\d-\d\d-\d\d$/.test(contract || '')) return '';
  const d = new Date(utc(contract) - 3 * 864e5);
  while (d.getUTCDay() > 4) d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}
export function signsSoon(file, now) { const n = daysUntil(file?.contract_date, now); return n !== null && n >= 0 && daysUntil(signRemind(file.contract_date), now) <= 0; }
export const signText = (n) => (n > 1 ? `חותמים על חוזה בעוד ${n} ימים` : n ? 'חותמים על חוזה מחר' : 'חותמים על חוזה היום');
export const startsSoon = (file, now) => { const n = daysUntil(file?.start_date, now); return n !== null && n >= 0 && n <= 31; };

// מסמכים שמתיישנים, ולכן מבקשים אותם מחדש ב"חידוש ניירת"
const RENEW = /תלוש|עובר ושב|אישור ניהול חשבון|יתרות הלוואות|רו״ח|אישור כולל|ריכוז נתוני אשראי|על תשלומי הקצבה/;
const RENEW_BASIC = ['3 תלושי שכר אחרונים (לכל לווה)', 'עובר ושב 3 חודשים אחרונים (כל חשבון, PDF)', 'אישור ניהול חשבון (כל חשבון)', 'דוח יתרות הלוואות / לוח סילוקין (אם יש)'];
// מה להוסיף לרשימת האיסוף, ואיזה מסמכים קיימים לפתוח מחדש. זכאות ונכס שכבר תקינים לא נפתחים שוב.
export function requestedDocs({ kinds, property = '', other = [], people = [], current = [] }, now = new Date()) {
  const want = [], reopen = new Set();
  if (kinds.includes('renew')) {
    const old = current.filter((d) => RENEW.test(d.title) && !d.removed);
    if (old.length) old.filter((d) => d.status !== 'missing').forEach((d) => reopen.add(d.id));
    else if (people.length) want.push(...people.flatMap((p) => personDocs(p, {}, now)).filter((d) => RENEW.test(d.title)));
    else want.push(...RENEW_BASIC.map((title) => ({ person: '', title })));
  }
  if (kinds.includes('eligibility')) want.push(...ELIGIBILITY.map((title) => ({ person: '', title })));
  if (kinds.includes('property')) want.push(...(PROPERTY[property] || []).map((title) => ({ person: '', title })));
  const add = [], seen = new Set();
  for (const d of [...want, ...other.map((title) => ({ person: '', title, manual: true }))]) {
    const key = `${d.person}|${d.title}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const have = current.find((x) => `${x.person || ''}|${x.title}` === key);
    if (!have) add.push(d);
    else if (have.removed || (d.manual && have.status !== 'missing')) reopen.add(have.id);
  }
  return { add, reopen: [...reopen] };
}

// מה מחכה למי שביקש הגשה (ל"משימות")
export function banksWaiting(rows, files, name) {
  return rows.filter((r) => ['requested', 'ready', 'failed'].includes(r.status) && String(r.requested_by || '').split(' ')[0] === name)
    .map((r) => ({ row: r, file: files.find((f) => f.id === r.case_id) })).filter((x) => x.file)
    .sort((a, b) => String(a.row.status_at).localeCompare(String(b.row.status_at)));
}

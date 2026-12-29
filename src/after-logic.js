// לוגיקה טהורה של "אחרי ביצוע" (PRD R77–R78): בלי DOM ובלי רשת.
import { firstName } from './logic.js';

// owner = האחראי שמוצע מראש. אפשר לשנות בכל משימה.
export const KINDS = {
  release: { title: 'שחרור נוסף', short: 'שחרור', owner: 'רפאל' },
  clean: { title: 'נסח נקי ממשכנתא', short: 'נסח נקי', owner: 'עו״ד' },
  notes: { title: 'הזמנת שטרות', short: 'שטרות', owner: 'רפאל' },
  fee: { title: 'תשלום שכר טרחה', short: 'שכר טרחה', owner: 'אבינתן' },
  equity: { title: 'תשלום מהון עצמי', short: 'הון עצמי', owner: 'לקוח' },
  registration: { title: 'רישום משכנתא', short: 'רישום משכנתא', owner: 'עו״ד' },
  other: { title: 'משימה אחרת', short: 'אחר', owner: 'רפאל' },
};
export const GROUPS = [['release', 'מחכים לשחרור נוסף'], ['clean', 'מחכים לנסח נקי'], ['more', 'משימות נוספות לאחר ביצוע']];
export const MONEY = ['release', 'fee', 'equity'];
// תזכורת כמה שבועות מראש, ולכן חייבים תאריך
export const ADVANCE = ['release', 'equity'];
export const FILTERS = ['release', 'clean', 'notes', 'fee'];
// השלב האחרון = המשימה בוצעה
export const STAGES = {
  release: [['start', 'להתחיל טיפול'], ['docs', 'ביקשנו מסמכים'], ['bank', 'נשלח לבנק'], ['released', 'שוחרר']],
  notes: [['order', 'צריך להזמין'], ['ordered', 'הוזמנו'], ['arrived', 'הגיעו']],
};
export const firstStage = (kind) => STAGES[kind]?.[0][0] || null;
export const lastStage = (kind) => STAGES[kind]?.at(-1)[0] || null;

export const openTasks = (tasks) => tasks.filter((t) => !t.done);
export const allDone = (tasks) => tasks.every((t) => t.done);
// לקוח מופיע פעם אחת, בקבוצה הראשונה שמתאימה
export function groupOf(tasks) {
  const kinds = new Set(openTasks(tasks).map((t) => t.kind));
  return kinds.has('release') ? 'release' : kinds.has('clean') ? 'clean' : 'more';
}
export const nextRelease = (tasks) => openTasks(tasks).filter((t) => t.kind === 'release').sort((a, b) => String(a.due_on || '').localeCompare(String(b.due_on || '')))[0] || null;
export const missingDate = (t) => ADVANCE.includes(t.kind) && !t.done && !t.due_on;

// קודם שחרור בלי תאריך, אחר כך לפי המועד הקרוב, ומי שאין לו מועד בסוף
export function sortAfter(clients, tasksOf) {
  const key = (c) => {
    const open = openTasks(tasksOf(c.id));
    if (open.some(missingDate)) return '0';
    return open.map((t) => t.due_on).filter(Boolean).sort()[0] || '9';
  };
  return [...clients].sort((a, b) => key(a).localeCompare(key(b)) || a.name.localeCompare(b.name, 'he'));
}

// שורה שנשארה פתוחה בלוח הבטחונות → סוג המשימה
export function kindOf(title) {
  const t = String(title || '');
  if (/שטר/.test(t)) return 'notes';
  if (/נסח נקי/.test(t)) return 'clean';
  if (/שכר טרחה/.test(t)) return 'fee';
  if (/רישום (ה)?משכנתא/.test(t)) return 'registration';
  return 'other';
}

export const money = (n) => `${Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 })} ₪`;
// "163,873" או "163873 ₪" → מספר. לא תקין → null
export function parseMoney(s) {
  const t = String(s ?? '').replace(/[,\s₪]/g, '');
  return /^\d+(\.\d{1,2})?$/.test(t) && Number(t) > 0 ? Number(t) : null;
}
export const dayText = (d) => { if (!d) return ''; const [y, m, x] = d.split('-'); return `${+x}.${+m}.${y.slice(2)}`; };

// מתי ולמי תצא התזכורת. השרת מחשב את אותו כלל (after_tasks_reminder), ומזיז משישי ושבת ליום ראשון.
export function reminderPlan(t, today) {
  if (t.done || !t.due_on || t.due_on < today) return null;
  const d = new Date(`${t.due_on}T00:00:00Z`);
  if (ADVANCE.includes(t.kind)) d.setUTCDate(d.getUTCDate() - 7 * (t.remind_weeks ?? 3));
  // הון עצמי: שישי ושבת מקדימים ליום חמישי
  if (t.kind === 'equity') while ([5, 6].includes(d.getUTCDay())) d.setUTCDate(d.getUTCDate() - 1);
  let on = d.toISOString().slice(0, 10);
  if (on < today) on = today;
  const x = new Date(`${on}T00:00:00Z`);
  while ([5, 6].includes(x.getUTCDay())) x.setUTCDate(x.getUTCDate() + 1);
  return { on: x.toISOString().slice(0, 10), to: t.kind === 'release' ? ['רפאל', 'אבינתן'] : [t.kind === 'equity' || t.owner === 'אבינתן' ? 'אבינתן' : 'רפאל'] };
}

// ===== סמארט (R78) =====
// סכום שונה מהמתוכנן = שחרור חלקי או אי-התאמה: לא מבקשים סימון, אדם בודק.
export function smartPlan(task, amount) {
  if (task.amount != null && Number(task.amount) !== Number(amount)) return { smart: 'problem', smart_note: `שוחררו ${money(amount)} במקום ${money(task.amount)}. לעדכן בסמארט ביד` };
  if (!task.due_on) return { smart: 'problem', smart_note: 'חסר מועד התשלום. לעדכן בסמארט ביד' };
  return { smart: 'todo', smart_note: null };
}
export const smartRequest = (client, task, amount, releasedOn) => [
  `עדכון תשלום בסמארט [שחרור ${task.id}]`,
  `לקוח: ${client.name} (בנק ${client.bank || 'לא ידוע'}). תשלום: ${money(amount)}, מועד ${dayText(task.due_on)}. שוחרר בפועל ב-${dayText(releasedOn)}.`,
  'בסמארט: כרטיס הלקוח ← העסקה ← לוח תשלומים. לסמן "שולם" (עיגול ה-✓) רק בשורה אחת שהלקוח, הסכום והמועד שלה תואמים בדיוק, לרענן ולוודא שהסימון נשמר.',
  'כבר מסומן "שולם" = בוצע. אין התאמה מדויקת, או יותר משורה אחת מתאימה = לא לסמן כלום, לכתוב "נכשל" ולהסביר מה כתוב בסמארט. לא לשנות שום שדה אחר ולא לשלוח כלום ללקוח.',
].join('\n');
// התשובה של המחשב הנייח לבקשה → מה לשמור במשימה, או null כשאין חדש
export function smartResult(task, requests) {
  if (task.smart !== 'asked') return null;
  const r = requests.find((x) => x.id === task.smart_req);
  if (r?.status === 'בוצע') return { smart: 'done', smart_note: null };
  if (r?.status === 'נכשל') return { smart: 'problem', smart_note: String(r.note || 'העדכון לא הצליח').slice(0, 300) };
  return null;
}
export const SMART_TAG = {
  todo: ['i-bad', 'הבקשה לסמארט לא נשלחה'], asked: ['ins-req', 'ממתין לעדכון בסמארט'], done: ['ins-sent', 'עודכן בסמארט ✓'], problem: ['i-bad', 'לבדוק בסמארט'],
};
export const doneText = (t) => (t.done && t.done_at ? `${firstName(t.done_by) || 'סומן'} · ${dayText(new Date(t.done_at).toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' }))}` : '');

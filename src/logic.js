// לוגיקה טהורה של לוח הבטחונות: בלי DOM ובלי רשת, כדי שאפשר לבדוק אותה ב-Node.

export function progress(items) {
  const active = (items || []).filter((i) => !i.removed);
  const total = active.length;
  const done = active.filter((i) => i.done).length;
  if (total === 0) return { done: 0, total: 0, percent: null, complete: false };
  return { done, total, percent: Math.round((done / total) * 100), complete: done === total };
}

// רשימת הפריטים של לקוח: מה שעוד לא בוצע למעלה, מה שבוצע למטה. בתוך כל קבוצה – הסדר המקורי (רפאל 21.12.2026).
export function openFirst(items) {
  return [...(items || [])].sort((a, b) => (a.done ? 1 : 0) - (b.done ? 1 : 0) || (a.position ?? 0) - (b.position ?? 0));
}

// גרירת משימות (רפאל 22.12.2026, PRD R28): ids = המשימות שהוזזו, בסדר החדש. הן מתחלקות ביניהן במקומות שכבר היו להן,
// וכל שאר השורות נשארות במקומן. מחזיר מפה id → position (1..N). אותו חישוב בדיוק נעשה בשרת (reorder_items).
export function reorder(items, ids) {
  const cur = [...(items || [])].sort((a, b) => a.position - b.position || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)).map((i) => i.id);
  const moved = [...new Set(ids)].filter((id) => cur.includes(id));
  const set = new Set(moved);
  let k = 0;
  return new Map(cur.map((id, n) => [set.has(id) ? moved[k++] : id, n + 1]));
}

// הזזה של שורה אחת מעלה (-1), מטה (+1) או לראש הרשימה ('top'). מחזיר את הסדר החדש, או null כשאין לאן לזוז.
export function moveId(ids, id, to) {
  const from = ids.indexOf(id);
  const target = to === 'top' ? 0 : from + to;
  if (from < 0 || target === from || target < 0 || target >= ids.length) return null;
  const out = ids.filter((x) => x !== id);
  out.splice(target, 0, id);
  return out;
}

// ===== ביטוחים: "הקם ליד" (רפאל 21.12.2026, PRD R15–R18) =====
export function isInsuranceItem(item) { return /^ביטוח (חיים|מבנה)/.test(String(item?.title || '').trim()); }

// התגית של שורת ביטוח, או null. meName – השם של מי שמחובר, כדי לכתוב "ביקשת" או "ביקש".
export function insTag(item, meName = '') {
  if (!item || item.done || !item.ins_status) return null;
  const who = firstName(item.ins_by);
  const note = item.ins_note ? ` · ${item.ins_note}` : '';
  if (item.ins_status === 'requested') {
    const verb = who && who === firstName(meName) ? 'ביקשת' : 'ביקש';
    return { cls: 'ins-req', text: item.ins_at ? `${verb} · ${formatWho(who || 'לא ידוע', item.ins_at)}` : verb };
  }
  if (item.ins_status === 'needs_id') return { cls: 'ins-id', text: `צריך ת״ז${note}` };
  if (item.ins_status === 'sent') return { cls: 'ins-sent', text: `לידים נשלחו${dayMonth(item.ins_at)}${note}` };
  return null;
}

// "הפעל את קלוד" (רפאל 28.12.2026, PRD R68): הבקשה שלי עוד לא נשלחה, ואפשר להמשיך אותה בלחיצה.
export function canOpenIns(item, meName = '') {
  return isInsuranceItem(item) && !item.done && !item.removed && ['requested', 'needs_id'].includes(item.ins_status) && !!meName && firstName(item.ins_by) === firstName(meName);
}
// "קח אליי" (רפאל 28.12.2026, PRD R67): בקשה של מישהו אחר שעוד לא נשלחה: ממתינה, או שנתקעה בשלב הת״ז.
export function canTakeIns(item, meName = '') {
  return isInsuranceItem(item) && !item.done && !item.removed && ['requested', 'needs_id'].includes(item.ins_status) && !!meName && firstName(item.ins_by) !== firstName(meName);
}
const dayMonth = (at) => {
  if (!at) return '';
  const p = Object.fromEntries(whoFmt.formatToParts(new Date(at)).map((x) => [x.type, x.value]));
  return ` · ${p.day}.${p.month}`;
};

// ===== חתימה ירוקה: "הכן חתימה ירוקה" (רפאל 21.12.2026) =====
// השורה של לאומי: "תשלומים המגיעים לנו לפי חוק המכר (ליווי לאומי) / התחייבות להסבת ערבות (ליווי אחר)".
// קלוד בוחר את הטופס לפי מה שלאומי שלח ב"בטחונות לווים", מכין סבב בחתימה ירוקה כטיוטה, ורפאל שולח בעצמו.
// שורת לאומי לחתימה ירוקה: השם המשותף, או השם המדויק אחרי שידוע הבנק המלווה ("תשלומים המגיעים לנו…" / "התחייבות להסבת ערבות…")
export function isSignItem(item) { return /^(תשלומים המגיעים לנו|התחייבות להסבת ערבות)/.test(String(item?.title || '').trim()); }

export function signTag(item, meName = '') {
  if (!item || item.done || !item.ins_status) return null;
  const note = item.ins_note ? ` · ${item.ins_note}` : '';
  if (item.ins_status === 'requested') return insTag(item, meName);
  if (item.ins_status === 'ready') return { cls: 'ins-id', text: `טיוטה מוכנה – לשלוח ללקוחות${note}` };
  if (item.ins_status === 'sent') return { cls: 'ins-sent', text: `נשלח לחתימה${dayMonth(item.ins_at)}${note}` };
  return null;
}

// "הפעל את קלוד" בחתימה ירוקה (רפאל 29.12.2026, PRD R74): ביקשתי טיוטה והיא עוד לא הוכנה.
export function canOpenSign(item, meName = '') {
  return isSignItem(item) && !item.done && !item.removed && item.ins_status === 'requested' && !!meName && firstName(item.ins_by) === firstName(meName);
}

// שורות שמחכות לאדם מסוים ("מחכה לך"): קודם אדום (צריך ת״ז / טיוטה מוכנה לשליחה), אחר כך "ביקשת" – מהישן לחדש.
export function insWaiting(items, clients, personName) {
  const who = firstName(personName);
  const live = new Map((clients || []).filter((c) => !c.archived).map((c) => [c.id, c]));
  const rank = { needs_id: 0, ready: 0, requested: 1 };
  return (items || [])
    .filter((i) => !i.done && !i.removed && i.ins_status in rank && firstName(i.ins_by) === who && live.has(i.client_id))
    .sort((a, b) => rank[a.ins_status] - rank[b.ins_status] || String(a.ins_at || '').localeCompare(String(b.ins_at || '')))
    .map((i) => ({ item: i, client: live.get(i.client_id), kind: isSignItem(i) ? 'sign' : 'ins' }));
}

// ===== "איך חותמים?" (רפאל 22.12.2026, PRD R30) =====
// מסמך שדורש עורך דין: במזרחי תצהיר דירה וייפוי כוח בלתי חוזר, בדיסקונט רק תצהיר דירה (רפאל 29.12.2026, PRD R73).
// "ייפוי כוח נוטריוני" = השם הישן, נשאר אצל לקוחות קיימים (רפאל 24.12.2026).
export function isLawyerItem(item, client) {
  const re = { 'דיסקונט': /^תצהיר דירה/, 'מזרחי טפחות': /^(תצהיר דירה|ייפוי כוח (בלתי חוזר|נוטריוני))/ }[client?.bank];
  return !!re && re.test(String(item?.title || '').trim());
}
// ההערה שנשמרת עם הבחירה. השרת קורא אותה ופותח לרפאל את המשימה המתאימה (open_lawyer_followup).
export const SIGNED_BY = { client: 'נחתם אצל עו״ד של הלקוח', branch: 'ייחתם בסניף מול עו״ד' };
export function signedNote(note, where) {
  const rest = String(note || '').split(' | ').filter((s) => s.trim() && !Object.values(SIGNED_BY).includes(s.trim()));
  return [SIGNED_BY[where], ...rest].join(' | ').slice(0, 300);
}

export function buildChecklist(templateRows) {
  return [...(templateRows || [])]
    .sort((a, b) => a.position - b.position)
    .map((r) => ({ title: r.title, optional: !!r.optional, manual: false, removed: false, done: false, position: r.position }));
}

// mode: 'default' (הכי פחות מתקדם קודם, גמורים בסוף) · 'due' (תאריך ביצוע קרוב קודם, בלי תאריך בסוף)
// · 'progress-desc' (מהגבוה לנמוך) · 'progress-asc' (מהנמוך לגבוה). שוויון – לפי שם.
// 'approval' (תוקף אישור עקרוני: הכי מעט זמן קודם, גם מי שפג; בלי תאריך בסוף). 'default' = מהנמוך לגבוה, ולכן אין לו כפתור.
export const SORTS = [['due', 'תאריך ביצוע', 'הדחוף קודם'], ['approval', 'תוקף אישור עקרוני', 'הדחוף קודם'], ['progress-desc', 'התקדמות', 'מהגבוה לנמוך'], ['progress-asc', 'התקדמות', 'מהנמוך לגבוה']];
export function sortClients(clients, progressById, mode = 'default') {
  const key = (c) => progressById[c.id] || { percent: null, complete: false };
  const pct = (c) => key(c).percent ?? 0;
  const byName = (a, b) => String(a.name).localeCompare(String(b.name), 'he');
  return [...clients].sort((a, b) => {
    if (mode === 'due' || mode === 'approval') {
      const f = mode === 'due' ? 'due_date' : 'approval_until', da = a[f] || '', db = b[f] || '';
      if (da !== db) return !da ? 1 : !db ? -1 : da < db ? -1 : 1;
      return byName(a, b);
    }
    if (mode === 'progress-desc' || mode === 'progress-asc') {
      const d = mode === 'progress-desc' ? pct(b) - pct(a) : pct(a) - pct(b);
      return d || byName(a, b);
    }
    const pa = key(a), pb = key(b);
    if (pa.complete !== pb.complete) return pa.complete ? 1 : -1;
    if (pct(a) !== pct(b)) return pct(a) - pct(b);
    return byName(a, b);
  });
}

// מצב תאריך הביצוע: עבר ('late'), בשלושת הימים הקרובים ('soon'), אחר כך ('later'), או בלי תאריך ('').
export function dueState(due, today = new Date()) {
  if (!due) return '';
  const t = new Date(today); t.setHours(0, 0, 0, 0);
  const [y, m, d] = String(due).split('-').map(Number);
  const days = Math.round((new Date(y, m - 1, d) - t) / 864e5);
  return days < 0 ? 'late' : days <= 3 ? 'soon' : 'later';
}
export const dueLabel = (due) => { if (!due) return ''; const [y, m, d] = String(due).split('-'); return `${+d}.${+m}.${String(y).slice(2)}`; };

// ===== על מי זה עכשיו + תוקף אישור עקרוני (רפאל 21.12.2026, PRD R21, R24) =====
export const OWNERS = ['לקוח', 'עו״ד', 'קבלן', 'רמ״י', 'בנקאי', 'רפאל', 'אבינתן'];
// תוקף אישור עקרוני: פג ('late'), 10 ימים או פחות ('soon'), אחרת ('later'), בלי תאריך ('').
export function approvalState(until, today = new Date()) {
  if (!until) return '';
  const t = new Date(today); t.setHours(0, 0, 0, 0);
  const [y, m, d] = String(until).split('-').map(Number);
  const days = Math.round((new Date(y, m - 1, d) - t) / 864e5);
  return days < 0 ? 'late' : days <= 10 ? 'soon' : 'later';
}

// חיפוש לפי מילים, בכל סדר ובלי תלות בסוג הגרש: "דוד בן" מוצא את "בן דוד" (PRD R69)
const plain = (s) => String(s ?? '').replace(/["״“”'׳’`]/g, '');
export function hasWords(query, ...fields) {
  const text = fields.map(plain).join(' ');
  return plain(query).split(/\s+/).filter(Boolean).every((w) => text.includes(w));
}
export function matchesSearch(client, query) { return hasWords(query, client.name, client.lawyer, client.bank); }

export function defaultReminderText(itemTitle, clientName) {
  return `תזכורת: ${itemTitle} – ${clientName}`;
}

const csvCell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;

export function toCsv(clients, itemsByClient) {
  const header = ['שם לקוח', 'סוג עסקה', 'בנק', 'עורך דין', 'תאריך ביצוע', 'אחוז', 'מסמכים חסרים'];
  const rows = clients.map((c) => {
    const items = itemsByClient[c.id] || [];
    const p = progress(items);
    const missing = items.filter((i) => !i.removed && !i.done).map((i) => i.title).join('; ');
    return [c.name, c.deal_type, c.bank, c.lawyer, dueLabel(c.due_date), p.percent === null ? '' : `${p.percent}%`, missing];
  });
  return '﻿' + [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n');
}

const whoFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Jerusalem', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
});

export function formatWho(name, isoDate) {
  const parts = Object.fromEntries(whoFmt.formatToParts(new Date(isoDate)).map((p) => [p.type, p.value]));
  return `${name} · ${parts.day}.${parts.month} ${parts.hour}:${parts.minute}`;
}

// ===== תאריכים בשעון ישראל =====
const ilParts = (d) => Object.fromEntries(
  new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hour12: false })
    .formatToParts(d).map((p) => [p.type, p.value]),
);
const dayKey = (d) => { const p = ilParts(d); return `${p.year}-${p.month}-${p.day}`; };
const dayNumber = (d) => { const p = ilParts(d); return Date.UTC(+p.year, +p.month - 1, +p.day) / 86400000; };
const WEEKDAYS = { Sun: 'ראשון', Mon: 'שני', Tue: 'שלישי', Wed: 'רביעי', Thu: 'חמישי', Fri: 'שישי', Sat: 'שבת' };

export const RECIPIENTS = { avinatan: 'אבינתן', rafael: 'רפאל' };

export function isTodayIL(iso, now = new Date()) {
  return dayKey(new Date(iso)) === dayKey(now);
}

export function whenLabel(iso, now = new Date()) {
  const d = new Date(iso), p = ilParts(d);
  const diff = dayNumber(d) - dayNumber(now);
  const day = diff === 0 ? 'היום' : diff === 1 ? 'מחר' : diff > 1 && diff < 7 ? WEEKDAYS[p.weekday] : `${p.day}.${p.month}`;
  return `${day} ${p.hour}:${p.minute}`;
}

export function reminderLabel(r, now = new Date()) {
  const who = RECIPIENTS[r.recipient] || r.recipient;
  if (r.status === 'sent') return `נשלחה ל${who}`;
  if (r.status === 'failed') return 'לא נשלחה – בדקו';
  return `תזכורת ל${who} · ${whenLabel(r.send_at, now)}`;
}

// "קרובים לסיום": 80% ומעלה, ועוד לא הושלם. "תזכורות היום": מה שעוד לא נשלח, לפי השעה (PRD R75).
export const isNearDone = (p) => !p.complete && p.percent !== null && p.percent >= 80;
export const remindersToday = (reminders, now = new Date()) => reminders
  .filter((r) => (r.status === 'pending' || r.status === 'queued') && isTodayIL(r.send_at, now))
  .sort((a, b) => new Date(a.send_at) - new Date(b.send_at));

export function statsFor(clients, items, reminders, now = new Date()) {
  const active = clients.filter((c) => !c.archived);
  const byClient = {};
  for (const i of items) (byClient[i.client_id] ||= []).push(i);
  const nearDone = active.filter((c) => isNearDone(progress(byClient[c.id]))).length;
  return { active: active.length, nearDone, remindersToday: remindersToday(reminders, now).length };
}

export function firstName(name) { return String(name || '').trim().split(/\s+/)[0] || ''; }
export function initials(name) { return String(name || '').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join(''); }

// טעינה בעמודים: השרת מחזיר עד 1000 שורות בכל פעם
export async function fetchAllPages(fetchPage, size = 1000) {
  const all = [];
  for (let from = 0; ; from += size) {
    const page = await fetchPage(from, from + size - 1);
    all.push(...page);
    if (page.length < size) return all;
  }
}

// הודעת וואטסאפ קבועה: אילו ביטחונות עוד חסרים ללקוח (רק פריטים פעילים שלא סומנו).
export function missingMessage(clientName, items, now = new Date()) {
  const date = now.toLocaleDateString('en-GB', { timeZone: 'Asia/Jerusalem' }).replace(/\//g, '.');
  const open = items.filter((i) => !i.removed && !i.done);
  const head = open.length
    ? `${clientName} – ביטחונות שעוד חסרים (${open.length}):\n${open.map((i, n) => `${n + 1}. ${i.title}${i.optional ? ' (לפי הצורך)' : ''}`).join('\n')}`
    : `${clientName} – כל הביטחונות התקבלו.`;
  return `${head}\n\nנכון ל-${date}`;
}

// ההודעה המקוצרת לאבינתן (רפאל 24.12.2026, PRD R35): מסמכי הקבלן / המוכרים / עורך הדין יחד = "ביטחונות",
// ביטוחים יחד, שוברים יחד. מסמכי הלקוחות לא מאוחדים: כל אחד בשורה משלו. הכלל הראשון שמתאים תופס.
const Q = '["״]';
const SHORT_RULES = [
  { label: 'שוברים', re: /שובר/ },
  { label: 'ביטוחים', re: /^ביטוח/ },
  { label: 'שמאות', re: /^שמאות/ },
  { label: 'תעודת זכאות', re: /תעודת זכאות/ },
  { label: 'הסכמת היזם', re: /^הסכמת היזם/ },
  { label: 'פתיחת חשבון', re: /^פתיחת חשבון/ },
  { label: 'ביטחונות', owners: ['קבלן', 'עו״ד', 'רמ״י'], not: /היזם/, re: new RegExp(
    `כתב התחייבות|התחייבות לרישום|המצאת ערבות|הערת אזהרה|הימנעות|מש${Q}ח|מוכרים|מוכר/|המוכר|מס שבח|מס רכישה|נאמנות|בלתי חוזרות|מכתב כוונות|לאחר רישום|אחרי הרישום|אישור עירייה|אישור זכויות|נסח|חסר קרקע|אישור (על חשבון|תשלום) הון עצמי|טופס טיולים|קיזוז`) },
];
// לא נכנס להודעה המקוצרת (רפאל 24.12.2026): אגרות, משכון ודפי עיון. הלקוחות מקבלים את זה בהודעת המשימות, והעיון במשרד.
const SHORT_SKIP = /פתיחת תיק|^העברה לחשבון|פרטי חשבון המשכנתא|רשם המשכונות|דפי? עיון|^משכון|^עיון/;
const LAWYER_TASK = /^לדאוג שעורך דין יגיע לסניף/;
const VERIFY = /^(לוודא שהמקור הגיע לבנק)\s*–\s*(.+)$/;
export function shortMissing(items) {
  const groups = new Map();
  for (const i of openFirst(items).filter((x) => !x.removed && !x.done)) {
    const t = String(i.title || '').trim();
    if (SHORT_SKIP.test(t) || LAWYER_TASK.test(t)) continue;
    const rule = SHORT_RULES.find((r) => !r.not?.test(t) && (r.re.test(t) || r.owners?.includes(i.owner)));
    // כל השאר בשם שלו, בלי סוגריים ובלי הפירוט שאחרי נקודתיים, כדי ששום דבר לא ייעלם מההודעה.
    const own = t.replace(/^אבינתן:\s*/, '').replace(/\s*\([^)]*\)/g, '').replace(/:\s.*$/, '').trim() || t;
    const verify = !rule && own.match(VERIFY);
    const label = rule ? rule.label : verify ? verify[1] : own;
    groups.set(label, [...(groups.get(label) || []), verify ? verify[2] : t]);
  }
  // המשימה של רפאל (להביא עורך דין לסניף) לא נכנסת. במקומה: המסמכים שהלקוחות חותמים עליהם בסניף, עד שהיא מסומנת.
  const branch = items.some((i) => !i.removed && !i.done && LAWYER_TASK.test(i.title))
    ? items.filter((i) => !i.removed && i.done && /^(ייפוי כוח|תצהיר דירה)/.test(i.title) && /בסניף/.test(i.note || '') && !/נחתם אצל/.test(i.note))
      .map((i) => (/^ייפוי/.test(i.title) ? 'ייפוי כוח בלתי חוזר' : 'תצהיר דירה')) : [];
  const lines = [...groups].map(([label, titles]) => {
    if (label === 'ביטוחים' && titles.length === 1) return /^ביטוח חיים/.test(titles[0]) ? 'ביטוח חיים' : 'ביטוח מבנה';
    return label === 'לוודא שהמקור הגיע לבנק' ? `${titles.join(' + ')} – ${label}` : label;
  });
  return branch.length ? [...lines, `${branch.join(' + ')} – חותמים בסניף`] : lines;
}
// client = { name, bank, deal_type }. בלאומי: אין שום שורה פעילה של תעודת זכאות → כותבים במפורש שאין זכאות.
export function shortMessage(client, items, now = new Date()) {
  const p = ilParts(now), day = `${p.day}.${p.month}`, lines = shortMissing(items);
  if (!lines.length) return items.some((i) => !i.removed && !i.done)
    ? `${client.name} – נשארו רק אגרות ומשימות של המשרד (${day}).` : `${client.name} – הכול התקבל (${day}).`;
  const none = client.bank === 'לאומי' && client.deal_type !== 'הלוואה לכל מטרה'
    && !items.some((i) => !i.removed && /תעודת זכאות/.test(i.title));
  return `${client.name} – חסר (${day}):\n${lines.map((l) => `• ${l}`).join('\n')}${none ? '\n\nאין זכאות' : ''}`;
}
export const whatsappUrl = (text) => `https://wa.me/?text=${encodeURIComponent(text)}`;

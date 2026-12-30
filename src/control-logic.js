// לוח הבקרה: חישובים בלי מסך (הועבר מ-Index.html של האפליקציה של גוגל, אותה התנהגות).
// data = מה ש-getData בשער מחזיר: a, b (שדות התיק), pending, requests, system, messages, hides, meetings.
// layout 2 = השער מאתר עמודות לפי כותרת. בלי layout = השער הישן, שקורא לפי מיקום (A–H, J–R):
// אז מסדרים כאן לפי הגיליון של היום. תאריך הביצוע (עמודה I) לא מגיע, ולכן אי אפשר לשנות אותו מהאתר.
export function normalize(data) {
  if (!data || data.layout === 2) return data;
  const a = data.a.map((r) => [...r.slice(0, 7), '']); // H היא תעודת זהות – לא נשמרת באתר
  const b = data.b.map((x) => ['', '', ...x.slice(0, 7).map((v) => v || '')]);
  return { ...data, a, b };
}
export const canEditExec = (data) => data?.layout === 2;

const LETTER = { 'א': 1, 'ב': 2, 'ג': 3, 'ד': 4, 'ה': 5, 'ו': 6, 'ז': 7, 'ח': 8, 'ט': 9, 'י': 10, 'כ': 20, 'ל': 30 };
export function stageKey(s) {
  const m = /^([א-ת]{1,3})\s*-/.exec(s || '');
  if (!m) return 999;
  return m[1].split('').reduce((n, c) => n + (LETTER[c] || 0), 0);
}
export const cleanMgr = (s) => String(s || '').replace(/^[^-]{1,3}-\s*/, '').trim();

export function parseDate(v, today = new Date()) {
  v = String(v || '').trim();
  if (!v) return null;
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(v);
  if (iso) return new Date(+iso[1], iso[2] - 1, +iso[3]);
  const p = v.split(/[./]/).map(Number);
  if (p.length < 2 || !p[0] || !p[1]) return null;
  let y = p[2] || today.getFullYear();
  if (y < 100) y += 2000;
  const d = new Date(y, p[1] - 1, p[0]);
  return isNaN(d) ? null : d;
}
const two = (n) => (n < 10 ? '0' : '') + n;
export const toInputDate = (d) => (d ? `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}` : '');
export function toSheetDate(v) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v || '');
  return m ? `${+m[3]}.${+m[2]}.${m[1].slice(2)}` : '';
}
export function since(iso, now = Date.now()) {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d)) return '';
  const days = Math.floor((now - d) / 864e5);
  return days <= 0 ? 'היום' : days === 1 ? 'מאתמול' : `לפני ${days} ימים`;
}
// 2026-12-22T10:30:00 -> 22.12.2026, 10:30. ערך אחר מוצג כמו שהוא.
export function meetDate(v) {
  const s = String(v || '').trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(s);
  if (!m) return s;
  return `${m[3]}.${m[2]}.${m[1]}` + (m[4] && `${m[4]}:${m[5]}` !== '00:00' ? `, ${m[4]}:${m[5]}` : '');
}

// שם אחד לכל לקוח (PRD R83): שם אחר של אותו לקוח מוצג בשם שבגיליון
export const nameOf = (data, name) => { const n = String(name || '').trim(); return data?.alias?.[n] || n; };

// שם שנכתב אחרת (PRD R87): "דוד וליז עובדיה" = "משפחת עובדיה". רק כשכל המילים של השם הקצר נמצאות בארוך, ויש בגיליון התאמה אחת בלבד.
// שם של מילה אחת חייב להיות שם המשפחה, כלומר המילה האחרונה. ספק = השם נשאר כמו שנכתב.
const NOISE = /^(משפחת|משפ|חתימות|חתימה|פגישה|פגישת|סיכום|זום|לקוח|לקוחות|של|הלוואת|הלוואות|קבלן|משכנתא|שחרור|נוסף)$/;
const nameWords = (s) => String(s || '').replace(/['׳"״\u200e\u200f\u202a-\u202e]/g, '').split(/[\s\-–,()/+]+/).filter((w) => w.length > 1 && !NOISE.test(w));
const bare = (w) => (w.length > 3 && w[0] === 'ו' ? w.slice(1) : w);
const inside = (a, b) => a.every((w) => b.some((x) => x === w || bare(x) === bare(w)));
export function matchName(name, names) {
  if (!name || names.includes(name)) return '';
  const n = nameWords(name); if (!n.length) return '';
  const same = names.filter((x) => { const w = nameWords(x); return w.length && (inside(w, n) || inside(n, w)); });
  if (same.length !== 1) return '';
  const w = nameWords(same[0]);
  return w.length === 1 && n.length > 1 && w[0] !== n.at(-1) ? '' : same[0];
}

export function clients(data) {
  if (!data) return [];
  const out = [];
  data.a.forEach((r, i) => {
    const b = data.b[i] || [];
    const name = String(r[0] || '').trim(), stage = String(r[2] || '').trim();
    if (!name || !stage || stage.includes('לא רלוונטי')) return;
    const prio = String(r[5] || '').trim();
    // תאריך ביצוע אחד (PRD R81): לקוח שבלוח הבטחונות – התאריך מהלוח, ולא מהגיליון
    const board = data.boardDue?.[name], sheetDue = (parseDate(b[1]) ? b[1] : b[8]) || '';
    out.push({
      row: i + 2, name, claude: String(r[1] || '').trim(), stage, deal: r[3] || '', notes: r[4] || '', prio, urgent: prio === 'דחוף',
      mgrRaw: r[6] || '', mgr: cleanMgr(r[6]), op: cleanMgr(r[7]), ruchami: b[0] || '', exec: parseDate(b[1]), execRaw: b[1] || '', expiry: b[2] || '',
      submitted: b[4] || '', bankClosed: b[5] || '', insurance: b[6] || '', claudeDocs: b[7] || '', mortgageExec: b[8] || '',
      due: board ? parseDate(board.on) : parseDate(sheetDue), dueRaw: board ? toSheetDate(board.on) : sheetDue, boardId: board?.id || '',
    });
  });
  return out;
}

// ===== המפעל: התחנות לפי השלב בגיליון (PRD R45–R48) =====
// keys = המספר של האות בתחילת השלב (א=1 … כ=20).
export const STATIONS = [
  { id: 1, name: 'הקמה', keys: [4, 17], what: 'מקימים תיקייה, סמארט, קישור חתימה והודעת פתיחה.', next: 'הכול הוקם וההודעה ללקוח מוכנה' },
  { id: 2, name: 'איסוף מסמכים', keys: [5, 6], what: 'מתייקים, בודקים ומכינים הודעת השלמות.', next: 'כל המסמכים תקינים והלקוח חתם' },
  { id: 3, name: 'אישור עקרוני', keys: [7, 8], what: 'מכינים מכתב מסכם, בוחרים בנקים ומגישים.', next: 'האישור תויק, עם סכום ותוקף' },
  { id: 4, name: 'חוזה', keys: [9], what: 'מחכים שהלקוח יחתום על חוזה.', next: 'החוזה החתום תויק ונבדק' },
  { id: 5, name: 'פגישה עם אבינתן', keys: [11, 18], what: 'קובעים פגישה ומסכמים אותה.', next: 'הסיכום מוכן. אם אבינתן ביקש מסמכים, התיק חוזר לאיסוף מסמכים' },
  { id: 6, name: 'ממתינים להתחלת תהליך', keys: [12, 19], what: 'מחכים לתאריך שבו מתחילים. חודש לפני נשלחת תזכורת לוודא שהכול קיים.', next: 'התאריך הגיע והניירת חודשה' },
  { id: 7, name: 'משא ומתן', keys: [2], what: 'בוחרים לאילו בנקים מגישים, ומשווים הצעות.', next: 'נבחרו בנק ותמהיל' },
  { id: 8, name: 'בטחונות', keys: [1], word: 'שמאות', what: 'אוספים את מה שהבנק ביקש, בלשונית "בטחונות".', next: 'כל השורות בלוח הבטחונות מסומנות' },
  { id: 9, name: 'בחינה', keys: [3], what: 'הבנק בודק את התיק.', next: 'הבנק ביצע, והסכום תואם להוראות החתומות' },
  { id: 10, name: 'בוצע', keys: [10], what: 'שולחים הודעה ללקוח וסוגרים את יתרת שכר הטרחה.', next: 'ההודעה יצאה והיתרה טופלה' },
  { id: 11, name: 'אחרי ביצוע', keys: [14], what: 'שחרורים נוספים, שטרות ורישום בטאבו.', next: 'כל המשימות נסגרו' },
];
export const SHELF = { id: 'shelf', name: 'פולואפ', keys: [20], what: 'לקוחות שנעצרו באמצע. כשהם חוזרים, מחזירים אותם לשלב המתאים.', next: '' };
// שלב שלא הכרנו לא נעלם: הוא מופיע ב"בלי תחנה".
export const NOWHERE = { id: 'none', name: 'בלי שלב', keys: [], what: 'השלב שכתוב בגיליון לא מוכר. צריך לבחור שלב מהרשימה.', next: '' };
export function stationOf(stage) {
  const k = stageKey(stage);
  return [...STATIONS, SHELF].find((s) => s.keys.includes(k)) || STATIONS.find((s) => s.word && String(stage).includes(s.word)) || NOWHERE;
}
// השלב בגיליון שמתאים לתחנה. שלבים של "לא רלוונטי" לא מוצעים אף פעם: הם מעלימים את התיק.
export const realStages = (list) => [...new Set(list.map((s) => String(s || '').trim()).filter((s) => s && !s.includes('לא רלוונטי')))];
export function stageFor(station, list) {
  const all = realStages(list);
  for (const k of station.keys) { const s = all.find((x) => stageKey(x) === k); if (s) return s; }
  return '';
}
// לוח הבטחונות מציג רק מי שבשלב בטחונות או בחינה (PRD R85). stages = השלבים בגיליון של התיקים שמחוברים ללקוח.
// 'on' בלוח · 'done' בגיליון כבר בוצע, נשאר עד שלוחצים "בוצע" · 'off' בשלב אחר, יורד מהלוח · 'missing' אין תיק מחובר, נשאר
export function boardPlace(stages) {
  const ids = stages.map((s) => stationOf(s).id);
  return !ids.length ? 'missing' : ids.some((i) => i === 8 || i === 9) ? 'on' : ids.some((i) => i === 10 || i === 11) ? 'done' : ids.includes('none') ? 'missing' : 'off';
}
export function nextStage(stage, list) {
  const at = STATIONS.indexOf(stationOf(stage));
  return at < 0 || at === STATIONS.length - 1 ? '' : stageFor(STATIONS[at + 1], list);
}
// חלק מתקפל בכרטיס. sub ו-body מגיעים אחרי esc.
export const section = (key, title, sub, body, open) => `<details class="k-sec" data-sec="${key}"${open ? ' open' : ''}><summary><b>${title}</b><span id="ksum-${key}">${sub}</span></summary><div class="k-sec-body">${body}</div></details>`;
export const stationById = (id) => [...STATIONS, SHELF, NOWHERE].find((s) => String(s.id) === String(id));
const order = (s) => (s.id === 'shelf' ? 90 : s.id === 'none' ? 99 : s.id);
export const byStation = (x, y) => order(stationOf(x.stage)) - order(stationOf(y.stage)) || y.urgent - x.urgent || x.name.localeCompare(y.name, 'he');
// "ממתינים" ו"משימות כלליות" בעמודת מנהל התיק הם לא אדם
export const hasOwner = (c) => !!c.mgr && !/ממתינ|משימות|כללי/.test(c.mgr);
// צבע קבוע לכל אחראי, וכפתורי סינון (R66, רפאל 27.12.2026)
export const OWNERS = ['רפאל', 'אבינתן'];
export const ownerClass = (name) => ({ 'רפאל': 'own-r', 'אבינתן': 'own-a' })[String(name || '').trim()] || '';
export const isContractorLoan = (c) => /הלוואת קבלן/.test(`${c.stage} ${c.deal} ${c.notes}`);
// אחרי הביצוע (תחנות 10–11) תאריך שעבר הוא תקין
export const isLate = (c, today) => !!c.due && c.due < today && ![10, 11].includes(stationOf(c.stage).id);

export const lateKey = (c) => `late|${c.name}|${c.dueRaw}`;
// "להוריד מהרשימה": לכל אדם בנפרד, ועד שהשלב של התיק משתנה.
export const clientKey = (c, viewAs) => `client|${viewAs}|${c.name}|${c.stage}`;

export function waitingParts(data, me, gone = {}, today = new Date()) {
  today = new Date(today); today.setHours(0, 0, 0, 0);
  const hidden = (k) => !!data && data.hides.includes(k);
  let cs = clients(data);
  const mine = data ? data.pending.filter((p) => p.owner === me && !gone[p.id]).sort((x, y) => String(x.createdAt).localeCompare(String(y.createdAt))) : [];
  const off = cs.filter((c) => hidden(clientKey(c, me)));
  cs = cs.filter((c) => !hidden(clientKey(c, me)));
  // דחוף בלי אחראי מופיע אצל שניהם, כדי שלא ייעלם (PRD R70)
  const urgent = cs.filter((c) => c.urgent && (c.mgr === me || !hasOwner(c)));
  const halted = me === 'אבינתן' ? cs.filter((c) => c.claude.includes('⏸')) : [];
  const late = cs.filter((c) => isLate(c, today) && c.mgr === me && !hidden(lateKey(c)));
  const meeting = me === 'אבינתן' ? cs.filter((c) => c.stage.indexOf('יא') === 0) : [];
  return { mine, urgent, halted, late, meeting, off, total: mine.length + urgent.length + halted.length + late.length };
}

// ===== "היום שלי" (PRD R72): לאיזה יום שייכת כל משימה =====
// משבצים רק מועד ברור: יום בשבוע + תאריך, "היום 15:00", או תשלום "עד" תאריך. תאריכים אחרים (תוקף, מייל ישן) לא נחשבים.
const DAY = '(\\d{1,2})[./](\\d{1,2})(?:[./](\\d{4}|\\d{2}))?(?![\\d.,/]*\\d)';
const EVENT = new RegExp(`(עד\\s+(?:יום\\s+)?)?(?:ראשון|שני|שלישי|רביעי|חמישי|שישי|שבת)\\s+${DAY}(?:\\)?,?\\s*(?:ב-|בשעה\\s+)?(\\d{1,2}:\\d{2}))?`, 'g');
const TODAY = new RegExp(`(?<![א-ת])היום,?\\s+(?:(\\d{1,2}:\\d{2})|${DAY})`, 'g');
const PAY = [new RegExp(`₪,?\\s*עד\\s+${DAY}`, 'g'), new RegExp(`(?:פעימה|תשלום)[^.\\n]{0,40}?ב-${DAY}`, 'g')];
const dayStart = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const addDays = (d, n) => { const x = dayStart(d); x.setDate(x.getDate() + n); return x; };
const dueKey = (id) => `due|${id}|`;
export const dueHide = (id, day) => dueKey(id) + day;
export const dueHides = (data, id) => (data?.hides || []).filter((k) => String(k).startsWith(dueKey(id)));
export function dueOf(p, hides = [], now = new Date()) {
  const mine = hides.filter((k) => String(k).startsWith(dueKey(p.id))).pop();
  if (mine) { const at = parseDate(mine.slice(dueKey(p.id).length)); if (at) return { at, time: '', type: 'set' }; }
  const today = dayStart(now), made = parseDate(p.createdAt) || today, text = String(p.text || ''), found = [];
  const add = (d, m, y, time, type) => {
    if (+m < 1 || +m > 12 || +d < 1 || +d > 31) return;
    let at = new Date(y ? (+y < 100 ? 2000 + +y : +y) : made.getFullYear(), m - 1, +d);
    if (!y && made - at > 180 * 864e5) at = new Date(at.getFullYear() + 1, m - 1, +d);
    found.push({ at, time: time ? time.padStart(5, '0') : '', type });
  };
  const id = /^mtg-remphone-.*-(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)-/.exec(p.id || '');
  if (id) add(id[3], id[2], id[1], `${id[4]}:${id[5]}`, 'event');
  for (const m of text.matchAll(EVENT)) add(m[2], m[3], m[4], m[5], m[1] ? 'pay' : 'event');
  for (const m of text.matchAll(TODAY)) { if (m[1]) add(made.getDate(), made.getMonth() + 1, made.getFullYear(), m[1], 'event'); else add(m[2], m[3], m[4], '', 'event'); }
  for (const re of PAY) for (const m of text.matchAll(re)) add(m[1], m[2], m[3], '', 'pay');
  found.sort((x, y) => x.at - y.at || (x.time || '99').localeCompare(y.time || '99'));
  return found.find((f) => f.at >= today) || found.filter((f) => f.type === 'pay').pop() || found.pop() || null;
}
export const DAY_GROUPS = [['today', 'להיום'], ['week', 'השבוע'], ['later', 'בהמשך'], ['none', 'בלי מועד']];
// פגישה שעברה = אולי לא רלוונטי. תשלום או מועד שקבעתם ועבר = נשאר למעלה, באדום.
export function dayGroup(due, now = new Date()) {
  if (!due) return 'none';
  const t = dayStart(now);
  if (due.at < t) return due.type === 'event' ? 'stale' : 'today';
  return due.at < addDays(t, 1) ? 'today' : due.at < addDays(t, 8) ? 'week' : 'later';
}
export function dueLabel(due, now = new Date()) {
  if (!due) return '';
  const t = dayStart(now), date = `${due.at.getDate()}.${due.at.getMonth() + 1}`, time = due.time ? ' ' + due.time : '';
  if (due.at < t) return `עבר ${date}`;
  if (due.at < addDays(t, 1)) return 'היום' + time;
  if (due.at < addDays(t, 2)) return 'מחר' + time;
  return (due.type === 'event' ? '' : 'עד ') + date + time;
}
// שורה קצרה: בלי שם הלקוח שכבר כתוב לידה
export function shortText(p) {
  const s = String(p.text || '').replace(/\s+/g, ' ').trim(), m = /^([^–:.]{2,40}?)(?: \([^)]*\))?\s*[–:]\s+/.exec(s);
  const cut = m && p.client && m[1].split(' ').some((w) => w.length > 2 && String(p.client).includes(w)) ? s.slice(m[0].length) : s;
  return cut.replace(/^דחוף[:,]?\s+(?=[א-ת\d])/, '');
}
// כל מה שמחכה לאדם, ברשימה אחת לפי מועד. waiting = ביטוחים, חתימות והגשות מלוח הבטחונות.
export function dayRows(data, me, gone = {}, waiting = [], now = new Date()) {
  const w = waitingParts(data, me, gone, now), rows = [], seen = new Set();
  for (const p of w.mine) {
    const due = dueOf(p, data.hides, now);
    rows.push({ key: 'p:' + p.id, kind: p.kind === 'task' || p.kind === 'approval' ? p.kind : 'question', name: nameOf(data, p.client) || 'כללי', text: shortText(p), group: dayGroup(due, now), due, hot: !due && /דחוף/.test(p.text || ''), label: dueLabel(due, now) || (/דחוף/.test(p.text || '') ? 'דחוף' : ''), late: !!due && due.at < dayStart(now), at: String(p.createdAt || ''), p });
  }
  for (const x of waiting) rows.push({ kind: 'board', group: x.red ? 'today' : 'none', label: x.red ? 'מחכה לך' : 'ביקשת', late: !!x.red, at: '', due: null, ...x, name: nameOf(data, x.name) });
  const client = (list, label, group, late) => list.forEach((c) => {
    if (seen.has(c.row)) return; seen.add(c.row);
    rows.push({ key: 'c:' + c.row, kind: 'client', name: c.name, text: String(c.notes || c.claudeDocs || c.stage).replace(/\s+/g, ' ').trim(), group, label, late, at: '', due: null, c });
  });
  client(w.urgent, 'דחוף', 'today', false);
  client(w.late, 'תאריך עבר', 'today', true);
  client(w.halted, 'מחכה להנחיה', 'none', false);
  // בתוך "להיום": שעה קרובה, מועד שעבר, היום בלי שעה, מחכה לך, דחוף, תאריך ביצוע שעבר
  const rank = (r) => (r.group !== 'today' ? 0 : r.due ? (r.late ? 1 : r.due.time ? 0 : 2) : r.kind === 'board' ? 3 : r.late ? 5 : 4);
  return rows.sort((x, y) => rank(x) - rank(y) || !!y.hot - !!x.hot || (x.due?.at || 0) - (y.due?.at || 0) || (x.due?.time || '99').localeCompare(y.due?.time || '99') || x.at.localeCompare(y.at));
}

export function pcState(system, now = new Date()) {
  const hb = (system || []).find((r) => r.id === 'heartbeat');
  const at = hb && hb.lastRun ? new Date(hb.lastRun) : null;
  if (!at || isNaN(at)) return { cls: '', text: 'המחשב הנייח עוד לא מחובר ללוח' };
  const min = (now - at) / 6e4;
  return min <= 10 ? { cls: 'ok', text: 'המחשב הנייח פועל' }
    : { cls: 'bad', text: 'המחשב הנייח לא מגיב מאז ' + at.toLocaleString('he-IL', { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'numeric' }) };
}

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

export function clients(data) {
  if (!data) return [];
  const out = [];
  data.a.forEach((r, i) => {
    const b = data.b[i] || [];
    const name = String(r[0] || '').trim(), stage = String(r[2] || '').trim();
    if (!name || !stage || stage.includes('לא רלוונטי')) return;
    const prio = String(r[5] || '').trim();
    out.push({
      row: i + 2, name, claude: String(r[1] || '').trim(), stage, deal: r[3] || '', notes: r[4] || '', prio, urgent: prio === 'דחוף',
      mgrRaw: r[6] || '', mgr: cleanMgr(r[6]), op: cleanMgr(r[7]), ruchami: b[0] || '', exec: parseDate(b[1]), execRaw: b[1] || '', expiry: b[2] || '',
      submitted: b[4] || '', bankClosed: b[5] || '', insurance: b[6] || '', claudeDocs: b[7] || '', mortgageExec: b[8] || '',
      due: parseDate(b[1]) || parseDate(b[8]), dueRaw: (parseDate(b[1]) ? b[1] : b[8]) || '',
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

export function pcState(system, now = new Date()) {
  const hb = (system || []).find((r) => r.id === 'heartbeat');
  const at = hb && hb.lastRun ? new Date(hb.lastRun) : null;
  if (!at || isNaN(at)) return { cls: '', text: 'המחשב הנייח עוד לא מחובר ללוח' };
  const min = (now - at) / 6e4;
  return min <= 10 ? { cls: 'ok', text: 'המחשב הנייח פועל' }
    : { cls: 'bad', text: 'המחשב הנייח לא מגיב מאז ' + at.toLocaleString('he-IL', { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'numeric' }) };
}

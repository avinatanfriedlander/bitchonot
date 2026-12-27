// לוגיקה טהורה של איסוף המסמכים (PRD R39–R44, רפאל 27.12.2026): בלי DOM ובלי רשת.
// רשימות המסמכים כאן הן הצ'קליסט של המשרד. קלוד משתמש באותן רשימות כשהוא מקים לקוח.

export const WORK = ['שכיר', 'עצמאי', 'בעל שליטה', 'אברך', 'קצבה', 'חופשת לידה', 'פנסיה', 'לא עובד'];
export const ROLES = ['לווה', 'ערב'];
export const STATUS = { missing: 'חסר', check: 'צריך לבדוק', bad: 'הגיע ולא תקין', ok: 'תקין' };
export const SHORT = { ...STATUS, bad: 'לא תקין', check: 'לבדוק' };
export const SOURCES = { 'פניאל': 'הגיע מפניאל', 'פרטי': 'לקוח פרטי', 'רפאל': 'לקוח של רפאל' };
export const STUCK_DAYS = 5;

// שנת המס האחרונה שיש עליה טופס 106: עד מרץ עוד לא יצא הטופס של השנה שנגמרה
export function taxYear(now = new Date()) { return now.getMonth() < 3 ? now.getFullYear() - 2 : now.getFullYear() - 1; }

const workDocs = (y) => ({
  שכיר: ['3 תלושי שכר אחרונים', `טופס 106 לשנת ${y}`],
  עצמאי: ['תעודת עוסק', `שומת מס לשנת ${y - 1}`, `אישור רו״ח על הכנסות ${y}`, `אישור רו״ח על הכנסות ${y + 1}`],
  'בעל שליטה': ['3 תלושי שכר אחרונים', `טופס 106 לשנים ${y - 1} ו-${y}`, `אישורי רו״ח על הכנסות ${y - 1}–${y + 1}`, 'תעודת התאגדות', `שומות מס ${y - 2} ו-${y - 1}`, 'דוח כספי מבוקר', 'מאזן בוחן'],
  אברך: ['אישור כולל עדכני', 'צילומי צ׳קים 3 חודשים (אם המלגה מופקדת בצ׳קים)'],
  קצבה: ['אישור ביטוח לאומי על תשלומי הקצבה', 'אישור ביטוח לאומי על אחוזי ותוקף הנכות (אם נכות)'],
  'חופשת לידה': ['3 תלושי שכר לפני הלידה', `טופס 106 לשנת ${y}`, 'אישור דמי לידה מביטוח לאומי', 'אישור חזרה לעבודה'],
  פנסיה: ['3 תלושי פנסיה אחרונים'],
  'לא עובד': [],
});
const PERSONAL = ['תעודת זהות – שני צדדים וספח', 'רישיון נהיגה או דרכון', 'דוח ריכוז נתוני אשראי', 'כתובת מייל'];
const BANK = ['אישור ניהול חשבון (כל חשבון)', 'עובר ושב 3 חודשים אחרונים (כל חשבון, PDF)', 'דוח יתרות הלוואות / לוח סילוקין (אם יש)'];
const SIGN = 'כתבי הסמכה (חתימה בקישור)';
export const PROPERTY = {
  'יד שנייה': ['נסח טאבו / אישור זכויות', 'חוזה רכישה', 'אישור דיווח למיסוי מקרקעין (מש״ח)'],
  'קבלן / דירה בהנחה': ['חוזה ונספח תשלומים', 'מפרט חתום', 'שוברי תשלום', 'אישור דיווח למיסוי מקרקעין (מש״ח)', 'הצהרת נכונות פרטים', 'אישור זכויות מהקבלן והיתר בנייה'],
  'בנייה עצמית': ['נסח טאבו / אישור זכויות מרמ״י', 'היתר בנייה', 'תוכניות בנייה והצעת מחיר'],
  שיפוץ: ['נסח טאבו / אישור זכויות מרמ״י', 'הצעת מחיר לשיפוץ'],
  מחזור: ['דוח יתרות לסילוק המשכנתא', 'נסח טאבו', 'התנהלות משכנתא לשנתיים אחרונות'],
};
export const MORTGAGE = ['דוח יתרת משכנתא קיימת'];
export const ELIGIBILITY = ['תעודת נישואין', 'אישור מהלך שירות ותעודת שחרור', 'אישור שירות לאומי', 'תצהיר אחים', 'אישור הריון מעל שבוע 24'];
const PRIVATE = ['הסכם התקשרות חתום', 'מקדמה ואסמכתא על התשלום'];

export function personDocs(p, { joint = false } = {}, now = new Date()) {
  const byWork = workDocs(taxYear(now));
  const titles = [...PERSONAL, ...(p.work || []).flatMap((w) => byWork[w] || []), ...(joint ? [] : BANK), SIGN];
  return [...new Set(titles)].map((title) => ({ person: p.name, title }));
}
// opts: joint (רק חשבונות משותפים), privateClient (הסכם ומקדמה), mortgage, property (שם מ-PROPERTY)
export function buildDocs(people, opts = {}, now = new Date()) {
  const general = [...(opts.joint ? BANK : []), ...(opts.mortgage ? MORTGAGE : []), ...(PROPERTY[opts.property] || []), ...(opts.privateClient ? PRIVATE : [])];
  return [...people.flatMap((p) => personDocs(p, opts, now)), ...general.map((title) => ({ person: '', title }))];
}

export function progress(docs) {
  const active = (docs || []).filter((d) => !d.removed);
  const n = { missing: 0, check: 0, bad: 0, ok: 0 };
  for (const d of active) n[d.status] += 1;
  const total = active.length;
  return { ...n, done: n.ok, total, percent: total ? Math.floor((n.ok / total) * 100) : null, complete: total > 0 && n.ok === total };
}

const RANK = { bad: 0, check: 1, missing: 2, ok: 3 };
export function groupByPerson(docs, people = []) {
  const order = [...people.map((p) => p.name)];
  for (const d of docs) if (d.person && !order.includes(d.person)) order.push(d.person);
  return [...order, ''].map((person) => ({
    person, info: people.find((p) => p.name === person) || null,
    docs: docs.filter((d) => (d.person || '') === person).sort((a, b) => RANK[a.status] - RANK[b.status] || a.position - b.position),
  })).filter((g) => g.docs.length);
}

// כמה ימים עברו מאז המסמך האחרון שהגיע (או מאז שנפתח התיק)
export function daysQuiet(client, docs, now = new Date()) {
  const last = docs.filter((d) => !d.removed && d.received_on).map((d) => d.received_on).concat(client.opened_on || []).sort().pop();
  if (!last) return 0;
  const [y, m, d] = last.split('-').map(Number);
  return Math.max(0, Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()) - new Date(y, m - 1, d)) / 864e5));
}
export const isStuck = (client, docs, now) => !progress(docs).complete && daysQuiet(client, docs, now) >= STUCK_DAYS;

export function sortIntake(clients, docsOf) {
  return [...clients].sort((a, b) => {
    const pa = progress(docsOf(a.id)), pb = progress(docsOf(b.id));
    return (pb.complete - pa.complete) || (pb.percent ?? 0) - (pa.percent ?? 0) || a.name.localeCompare(b.name, 'he');
  });
}

// הודעת השלמות ללקוח בנוסח הקבוע. "צריך לבדוק" לא נכנס (זה עלינו), וגם לא ההערות הפנימיות.
const isSign = (t) => /^(כתבי הסמכה|הסכם התקשרות)/.test(t);
export function requestMessage(client, docs) {
  const open = groupByPerson(docs.filter((d) => !d.removed && (d.status === 'missing' || d.status === 'bad')), client.people).flatMap((g) => g.docs.sort((a, b) => a.position - b.position));
  const lines = new Map();
  for (const d of open.filter((x) => !isSign(x.title))) {
    const text = d.ask || d.title;
    lines.set(text, [...(lines.get(text) || []), ...(d.person ? [d.person] : [])]);
  }
  const sign = open.some((d) => isSign(d.title));
  if (!lines.size && !sign) return '';
  return ['שלום וברכה😊',
    ...(lines.size ? [docs.some((d) => d.received_on) ? 'לאחר מעבר על המסמכים שנשלחו, יש להשלים את המסמכים הבאים:' : 'לצורך התקדמות, יש להעביר את המסמכים הבאים:', '', ...[...lines].map(([t, who]) => `- ${t}${who.length ? ` – ${who.join(' + ')}` : ''}`)] : []),
    ...(sign ? ['', `${lines.size ? 'כמו כן, ט' : 'ט'}רם חתמתם בקישור:`, '[להדביק כאן את הקישור]'] : []),
    '', 'בבקשה להעביר לכאן או למייל office@friedlanderm.com', 'זמינים לכל שאלה ועניין', 'פרידלנדר - משכנתא מאושרת😃'].join('\n');
}
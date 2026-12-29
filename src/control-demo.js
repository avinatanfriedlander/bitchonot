// נתוני דוגמה ללוח הבקרה במצב הדגמה (localhost?demo) בלבד. שמות בדויים, שום דבר לא נשמר.
const iso = (minsAgo) => { const d = new Date(Date.now() - minsAgo * 6e4); const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:00`; };
const dm = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'][d.getDay()] + ' ' + d.getDate() + '.' + (d.getMonth() + 1); };
const R = (name, claude, stage, prio, mgr, exec, notes = '') => ({ a: [name, claude, stage, 'יד שנייה', notes, prio, mgr, 'ב- רוחמי'], b: ['', exec, '', '', '', '', '', 'חסר תלוש 11', ''] });
const rows = [
  R('משפחת דוגמה', '📥 איסוף מסמכים', 'א - בטחונות', 'דחוף', 'א- אבינתן', '', 'מחכים לשמאות'),
  R('לקוח ניסיון', '⏸️ ממתין להנחיה מאבינתן', 'ב - משא ומתן', '', 'א- אבינתן', '1.12.26'),
  R('משפחת בדיקה', '🏦 הוגש לבנקים – תיוק בלבד', 'ז - הגשה לאישור עקרוני', 'דחוף', 'ב- רפאל', ''),
  R('זוג לדוגמה', '', 'יא - ממתינים לפגישה עם אבינתן', '', 'א- אבינתן', ''),
  R('משפחת הדגמה', '✅ הסתיים', 'י - בוצע', '', 'ב- רפאל', '28.11.26'),
  R('משפחת תבנית', '📥 איסוף מסמכים', 'יב - ממתינים להתחלת תהליך משכנתא', '', 'ג- ממתינים', '', 'הלוואת קבלן, להתחיל בחודש 5'),
  R('לקוח שנעצר', '📥 איסוף מסמכים', 'כ - פולואפ', '', '', '', 'לדבר בחודש 1'),
  R('משפחת מדגם', '📥 איסוף מסמכים', 'שלב שלא קיים', '', 'ב- רפאל', ''),
];
let data = {
  me: 'אבינתן', layout: 2, a: rows.map((r) => r.a), b: rows.map((r) => r.b),
  pending: [
    { id: 'p1', owner: 'אבינתן', kind: 'question', client: 'משפחת דוגמה', text: 'הגיע קובץ בשם scan_001.pdf. של מי הוא?', options: 'משפחת דוגמה | לקוח ניסיון', createdAt: iso(300) },
    { id: 'p2', owner: 'אבינתן', kind: 'approval', client: 'לקוח ניסיון', text: 'טיוטת מייל לבנק מוכנה.', approvalText: 'מאשר לשלוח את המייל לבנק של לקוח ניסיון', createdAt: iso(60) },
    { id: 'p3', owner: 'רפאל', kind: 'task', client: '', text: 'להתקשר לשמאי', createdAt: iso(30) },
    // "היום שלי": דוגמה לכל קבוצה
    { id: 'd1', owner: 'אבינתן', kind: 'task', client: 'משפחת דוגמה', text: 'דוגמה – לאשר את שעת החתימה: היום 15:00, בזום. לוודא לפני כן שהמסמך חתום ועבר לבנק.', createdAt: iso(20) },
    { id: 'd2', owner: 'אבינתן', kind: 'task', client: 'משפחת ניסיון', text: `ניסיון – להשיג אישור מעודכן מהבנק לפני החתימות (${dm(1)}, 10:00).`, createdAt: iso(1500) },
    { id: 'd3', owner: 'אבינתן', kind: 'task', client: 'משפחת בדיקה', text: `בדיקה – לבקש דחייה בכתב: דרישת תשלום, 100,000 ₪ עד ${dm(3).split(' ')[1]}.`, createdAt: iso(90) },
    { id: 'd4', owner: 'אבינתן', kind: 'task', client: 'משפחת הדגמה', text: `הדגמה – פעימה של 50,000 ₪ ב-${dm(30).split(' ')[1]}. להכין שובר.`, createdAt: iso(4000) },
    { id: 'd5', owner: 'אבינתן', kind: 'question', client: 'זוג לדוגמה', text: `זום למחר (${dm(-5)}) 11:00: לא כתוב אם הפגישה בזום. להקים?`, options: 'לא צריך | כן, להקים זום', createdAt: iso(8700) },
    ...Array.from({ length: 13 }, (_, i) => ({ id: 'e' + i, owner: 'אבינתן', kind: i % 2 ? 'task' : 'question', client: 'משפחת תבנית', text: `תבנית – להוסיף להודעה ללקוח בקשה למסמך מספר ${i + 1}? האישור הקודם בתוקף עד 15.6.`, options: i % 2 ? '' : 'כן, להוסיף | לא צריך', createdAt: iso(3000 + i * 1440) })),
  ],
  requests: [{ id: 'r1', client: 'משפחת דוגמה', row: 2, action: 'חידוש ניירת', extra: '', by: 'אבינתן', at: iso(90), status: 'בוצע', note: 'נשלח לקבוצה' }],
  system: [{ id: 'heartbeat', name: '', lastRun: iso(2), ok: 'TRUE' }, { id: 'whatsapp', name: 'סבב הוואטסאפ (כל 5 דקות)', lastRun: iso(2), ok: 'TRUE', note: '' }, { id: 'invoices', name: 'חשבוניות (כל יום ב-20:00)', lastRun: iso(1500), ok: 'FALSE', note: 'לא נמצא קובץ' }],
  messages: [{ _row: 2, client: 'משפחת דוגמה', text: 'שלום, חסרים עוד: תלוש 11 ודף עו"ש.', at: iso(200) }],
  hides: [], meetings: [{ id: 'm1', client: 'משפחת דוגמה', date: '2026-12-15T10:30:00', type: 'פגישת ייעוץ', summary: 'סיכום קצר לדוגמה.', file: '' }],
  lists: { B: null, C: ['ה - איסוף מסמכים', 'ד  - הקמה ראשונית', 'ו - מעבר על מסמכים', 'ז - הגשה לאישור עקרוני', 'ח - התקבל אישור עקרוני', 'ט - ממתינים לחתימה על חוזה', 'ב - משא ומתן', 'א - בטחונות', 'ג - בחינה', 'י - בוצע', 'יד - ת לא רלוונטי', 'יא - ממתינים לפגישה עם אבינתן', 'יב - ממתינים להתחלת תהליך משכנתא', 'יד - משימות לאחר ביצוע', 'יז - יש להקים', 'יח - תואמה פגישה', 'יט - הלוואת קבלן', 'כ - פולואפ', 'שמאות'], F: null, G: null },
};
export async function controlCall(fn, args = []) {
  await new Promise((r) => setTimeout(r, 150));
  data = { ...data, at: iso(0) };
  if (fn === 'getData') return JSON.parse(JSON.stringify(data));
  if (fn === 'answerPending') { data.pending = data.pending.filter((p) => p.id !== args[0]); return true; }
  if (fn === 'hideItem') { data.hides.push(args[0]); return true; }
  if (fn === 'unhideItem') { data.hides = data.hides.filter((k) => k !== args[0]); return true; }
  if (fn === 'saveClient') {
    const map = { B: ['a', 1], C: ['a', 2], E: ['a', 4], F: ['a', 5], G: ['a', 6], K: ['b', 1] };
    for (const [k, v] of Object.entries(args[2])) data[map[k][0]][args[0] - 2][map[k][1]] = v;
    return true;
  }
  if (fn === 'addRequest' || fn === 'addTask') {
    const [row, client, action, extra] = fn === 'addTask' ? ['', '', 'משימה כללית', args[0]] : args;
    data.requests.push({ id: 'r' + Date.now(), client, row, action, extra, by: 'אבינתן', at: iso(0), status: 'חדש', note: '' });
    return 'ok';
  }
  throw new Error('פעולה לא מוכרת.');
}

// מצב הדגמה לבדיקת המראה בלבד: נתונים לדוגמה בזיכרון, בלי ענן.
// נטען רק במחשב המקומי (localhost) עם ?demo בכתובת. לא נשמר כלום.
import { buildTemplateSeed } from './templates.js';
import { reorder } from './logic.js';
import { buildDocs } from './intake-logic.js';
import { reminderPlan } from './after-logic.js';
import { signRemind } from './case-logic.js';
import { controlCall as demoCall } from './control-demo.js';

const uid = () => crypto.randomUUID();
const me = { email: 'demo@local', display_name: 'אבינתן פרידלנדר', role: 'admin' };
let templates = buildTemplateSeed().map((t) => ({ id: uid(), ...t }));
const clients = [], items = [], reminders = [];
let listener = () => {};
const emit = (table, type, row) => setTimeout(() => listener(table, type, { ...row }), 0);

function seedClient(name, deal_type, bank, lawyer, pct, archived = false) {
  const id = uid();
  clients.push({ id, name, deal_type, bank, lawyer, notes: null, archived, created_at: new Date().toISOString() });
  const list = templates.filter((t) => t.deal_type === deal_type && t.bank === bank).sort((a, b) => a.position - b.position);
  const doneCount = Math.round((list.length * pct) / 100);
  list.forEach((t, i) => items.push({
    id: uid(), client_id: id, position: t.position, title: t.title, optional: t.optional, manual: false, removed: false,
    done: i < doneCount, done_by: i < doneCount ? 'רפאל' : null, done_at: i < doneCount ? '2026-12-20T12:03:00Z' : null, note: null,
  }));
  return id;
}

const dayOff = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
const levi = seedClient('משפחת לוי', 'יד שנייה', 'מזרחי טפחות', 'דנה כהן', 72);
seedClient('משפחת כהן', 'דירה מקבלן', 'הפועלים', 'יוסי בר', 85);
clients[0].due_date = dayOff(10); clients[1].due_date = dayOff(-2);
seedClient('משפחת אברהם', 'מחיר למשתכן', 'לאומי', 'נועה גל', 100);
seedClient('משפחת ישראלי', 'יד שנייה – נכס לא רשום', 'דיסקונט', 'רון לוי', 45);
clients[3].due_date = dayOff(2);
seedClient('משפחת פרץ', 'יד שנייה', 'הבינלאומי', 'ענבר רז', 90);
seedClient('משפחת בן דוד', 'מחיר למשתכן', 'הפועלים', 'עידן שגב', 60);
const leviItems = items.filter((i) => i.client_id === levi);
items.push({ id: uid(), client_id: levi, position: 999, title: 'לבקש נסח מעו״ד', optional: false, manual: true, removed: false, done: false, done_by: null, done_at: null, note: null });
reminders.push({ id: uid(), item_id: leviItems[12].id, client_id: levi, recipient: 'avinatan', send_at: '2026-12-27T07:00:00Z', text: 'תזכורת', status: 'pending' });
// ביטוחים לדוגמה: כל שורת ביטוח שעוד לא בוצעה פתוחה, ובשלוש הראשונות – שלושת המצבים
const openIns = items.filter((i) => /^ביטוח (חיים|מבנה)/.test(i.title));
openIns.forEach((i) => Object.assign(i, { done: false, done_by: null, done_at: null }));
const insDemo = [
  { ins_status: 'needs_id', ins_by: 'אבינתן פרידלנדר', ins_note: 'בוט מגדל – חיים' },
  { ins_status: 'requested', ins_by: 'אבינתן פרידלנדר', ins_note: null },
  { ins_status: 'sent', ins_by: 'רפאל', ins_note: 'מגדל + ישיר' },
];
insDemo.forEach((p, n) => openIns[n] && Object.assign(openIns[n], p, { ins_at: new Date(Date.now() - (n + 1) * 3600e3).toISOString() }));
// חתימה ירוקה לדוגמה: שורה בלי בקשה (כפתור) ושורה עם טיוטה מוכנה (אדום + "שלחתי ללקוחות")
const SIGN_TITLE = 'תשלומים המגיעים לנו לפי חוק המכר (ליווי לאומי) / התחייבות להסבת ערבות (ליווי אחר)';
const signRow = (cid, p) => items.push({ id: uid(), client_id: cid, position: 50, title: SIGN_TITLE, optional: false, manual: false, removed: false, done: false, done_by: null, done_at: null, note: null, ...p });
signRow(clients[2].id, { ins_status: 'ready', ins_by: 'אבינתן פרידלנדר', ins_at: new Date(Date.now() - 1800e3).toISOString(), ins_note: 'התחייבות להסבת ערבות' });
signRow(clients[5].id, {});
// "אצל …" ותוקף אישור עקרוני לדוגמה
clients[0].approval_until = dayOff(6); clients[2].approval_until = dayOff(40);
items.filter((i) => i.client_id === clients[0].id && !i.done).slice(0, 3).forEach((i, n) => { i.owner = ['לקוח', 'עו״ד', 'רפאל'][n]; });

const patch = (arr, table, id, p) => {
  const row = arr.find((r) => r.id === id);
  if (!row) throw new Error('not found');
  Object.assign(row, p);
  emit(table, 'UPDATE', row);
  return { ...row };
};

export async function session() { return { user: { email: me.email } }; }
export async function signIn() {}
export async function signUp() {}
export async function resetPassword() {}
export async function setPassword() {}
export async function signOut() { location.search = ''; }
export function onAuthChange() { return { data: { subscription: { unsubscribe() {} } } }; }
export async function currentMember() { return me; }
export async function loadAll() {
  return { clients: clients.map((c) => ({ ...c })), items: items.map((i) => ({ ...i })), reminders: reminders.map((r) => ({ ...r })), templates: templates.map((t) => ({ ...t })), intake_clients: intake.map((c) => ({ ...c })), intake_docs: intakeDocs.map((d) => ({ ...d })), case_files: caseFiles.map((c) => ({ ...c })), case_banks: caseBanks.map((c) => ({ ...c })), after_clients: after.map((c) => ({ ...c })), after_tasks: afterTasks.map((t) => ({ ...t })) };
}
export function subscribe(onChange, onStatus) { listener = onChange; onStatus && onStatus('SUBSCRIBED'); return () => { listener = () => {}; }; }

export async function toggleItem(id, done) {
  return patch(items, 'items', id, { done, done_by: done ? 'אבינתן פרידלנדר' : null, done_at: done ? new Date().toISOString() : null });
}
export async function setItemRemoved(id, removed) { return patch(items, 'items', id, { removed }); }
export async function setInsurance(id, status) {
  if (status === 'sent') return patch(items, 'items', id, { ins_status: status, ins_at: new Date().toISOString() });
  return patch(items, 'items', id, status ? { ins_status: status, ins_by: me.display_name, ins_at: new Date().toISOString(), ins_note: null } : { ins_status: null, ins_by: null, ins_at: null, ins_note: null });
}
export async function setItemOwner(id, owner) { return patch(items, 'items', id, { owner: owner || null }); }
export async function setItemNote(id, note) { return patch(items, 'items', id, { note: note.trim() || null }); }
export async function setSigned(id, note) {
  return patch(items, 'items', id, { note, done: true, done_by: me.display_name, done_at: new Date().toISOString() });
}
export async function deleteItem(id) {
  const i = items.findIndex((r) => r.id === id);
  const [row] = items.splice(i, 1);
  emit('items', 'DELETE', { id: row.id });
}
export async function reorderItems(clientId, ids) {
  for (const [id, position] of reorder(items.filter((i) => i.client_id === clientId), ids)) patch(items, 'items', id, { position });
}
export async function addManualItem(clientId, title, position) {
  const row = { id: uid(), client_id: clientId, position, title: title.trim(), optional: false, manual: true, removed: false, done: false, done_by: null, done_at: null, note: null };
  items.push(row); emit('items', 'INSERT', row); return { ...row };
}
export async function createClient({ name, deal_type, bank, lawyer, notes }) {
  const id = seedClient(name.trim(), deal_type, bank, lawyer || null, 0);
  const c = clients.find((x) => x.id === id); c.notes = notes || null;
  emit('clients', 'INSERT', c);
  items.filter((i) => i.client_id === id).forEach((i) => emit('items', 'INSERT', i));
  return id;
}
export async function updateClient(id, p) { return patch(clients, 'clients', id, p); }
export async function deleteClient(id) {
  const i = clients.findIndex((c) => c.id === id);
  clients.splice(i, 1);
  emit('clients', 'DELETE', { id });
}
export async function createReminder(r) {
  const row = { id: uid(), status: 'pending', ...r };
  reminders.push(row); emit('reminders', 'INSERT', row); return { ...row };
}
export async function cancelReminder(id) { return patch(reminders, 'reminders', id, { status: 'cancelled' }); }
export async function saveTemplates(deal_type, bank, rows) {
  templates = templates.filter((t) => !(t.deal_type === deal_type && t.bank === bank))
    .concat(rows.map((r, i) => ({ id: uid(), deal_type, bank, position: i + 1, title: r.title, optional: !!r.optional })));
  return templates.map((t) => ({ ...t }));
}
// ===== איסוף מסמכים לדוגמה =====
const intake = [], intakeDocs = [];
const stamp = (d) => Object.assign(d, { received_on: d.status === 'missing' ? null : d.received_on || dayOff(0), done_by: d.status === 'ok' ? me.display_name : null, done_at: d.status === 'ok' ? new Date().toISOString() : null });
function seedIntake(c, docs, statuses = [], opened = 0) {
  const id = uid();
  intake.push({ id, notes: null, manager: null, source: null, deal_type: null, archived: false, board_client_id: null, opened_on: dayOff(-opened), created_at: new Date().toISOString(), ...c });
  docs.forEach((d, i) => intakeDocs.push(stamp({ id: uid(), client_id: id, position: i + 1, status: statuses[i % (statuses.length || 1)] || 'missing', note: null, ask: null, manual: false, removed: false, received_on: statuses.length ? dayOff(-opened) : null, ...d })));
  return id;
}
const couple = [{ name: 'דוד', role: 'לווה', work: ['שכיר'] }, { name: 'שרה', role: 'לווה', work: ['עצמאי'] }, { name: 'משה', role: 'ערב', work: ['אברך', 'קצבה'] }];
seedIntake({ name: 'משפחת מזרחי', source: 'פניאל', deal_type: 'יד שנייה', people: couple, notes: 'ממתינים לחוזה' }, buildDocs(couple, { privateClient: true }), ['ok', 'ok', 'missing', 'bad', 'ok', 'check'], 7);
seedIntake({ name: 'משפחת אוחיון', deal_type: 'מחזור', people: couple.slice(0, 1) }, buildDocs(couple.slice(0, 1), { property: 'מחזור' }), ['ok'], 2);
seedIntake({ name: 'משפחת ביטון', people: couple.slice(0, 2) }, buildDocs(couple.slice(0, 2), { joint: true }));
Object.assign(intakeDocs.find((d) => d.status === 'bad'), { note: 'הגיע חודש אחד בלבד', client_update: '27.12 כתב שהדפים החסרים יישלחו בשבוע הבא', ask: 'עובר ושב של שלושה חודשים מלאים' });
export async function createIntake({ docs, ...c }) { return seedIntake({ ...c, source: c.source || null, manager: c.manager || null, deal_type: c.deal_type || null, notes: c.notes || null }, docs); }
export async function updateIntake(id, p) { return patch(intake, 'intake_clients', id, p); }
export async function deleteIntake(id) { intake.splice(intake.findIndex((c) => c.id === id), 1); for (let i = intakeDocs.length; i--;) if (intakeDocs[i].client_id === id) intakeDocs.splice(i, 1); emit('intake_clients', 'DELETE', { id }); }
export async function updateIntakeDoc(id, p) { const d = intakeDocs.find((x) => x.id === id); Object.assign(d, p); return patch(intakeDocs, 'intake_docs', id, stamp(d)); }
export async function addIntakeDocs(rows) { return rows.map((r) => { const d = stamp({ id: uid(), status: 'missing', note: null, ask: null, removed: false, received_on: null, ...r }); intakeDocs.push(d); return { ...d }; }); }
export async function deleteIntakeDoc(id) { intakeDocs.splice(intakeDocs.findIndex((d) => d.id === id), 1); emit('intake_docs', 'DELETE', { id }); }
// ===== הכרטיס של התיק לדוגמה =====
const caseFiles = [], caseBanks = [];
export async function saveCase(row) {
  let f = caseFiles.find((x) => x.sheet_name === row.sheet_name);
  if (!f) { f = { id: uid(), contract_date: null, start_date: null, remind_on: null, intake_client_id: null, board_client_id: null }; caseFiles.push(f); }
  Object.assign(f, row);
  if ('start_date' in row || 'contract_date' in row) {
    reminders.filter((r) => r.case_id === f.id).forEach((r) => { r.status = 'cancelled'; });
    const rem = (date, months, recipient, kind) => { const d = new Date(date + 'T21:00:00Z'); d.setUTCMonth(d.getUTCMonth() + months); if (d > new Date()) reminders.push({ id: uid(), item_id: null, client_id: null, case_id: f.id, recipient, kind, send_at: d.toISOString(), text: 'תזכורת', status: 'pending' }); };
    if (f.contract_date) rem(signRemind(f.contract_date), 0, 'avinatan', 'contract-before');
    if (f.remind_on) rem(f.remind_on, 0, 'avinatan', 'contract-chosen');
    if (f.start_date) for (const r of ['avinatan', 'rafael']) rem(f.start_date, -1, r, 'start-month');
  }
  return { ...f };
}
export async function renameCase(id, sheet_name) { return patch(caseFiles, 'case_files', id, { sheet_name }); }
export async function addCaseBank(row) { const b = { id: uid(), status: 'selected', note: null, requested_by: null, status_at: new Date().toISOString(), ...row }; caseBanks.push(b); return { ...b }; }
export async function updateCaseBank(id, p) { return patch(caseBanks, 'case_banks', id, { ...p, status_at: new Date().toISOString(), ...(p.status === 'requested' ? { requested_by: me.display_name } : p.status === 'selected' ? { requested_by: null, note: null } : {}) }); }
export async function deleteCaseBank(id) { caseBanks.splice(caseBanks.findIndex((b) => b.id === id), 1); }
// ===== אחרי ביצוע לדוגמה (שמות בדויים) =====
const after = [], afterTasks = [];
// חיקוי של השרת: תזכורות וחותמת "מי סימן"
function afterRemind(t) {
  reminders.filter((r) => r.after_task_id === t.id && r.status === 'pending').forEach((r) => { r.status = 'cancelled'; });
  const p = reminderPlan(t, dayOff(0));
  if (p) for (const w of p.to) reminders.push({ id: uid(), item_id: null, client_id: null, after_task_id: t.id, recipient: w === 'אבינתן' ? 'avinatan' : 'rafael', kind: 'after', send_at: `${p.on}T07:00:00Z`, text: `תזכורת: ${after.find((c) => c.id === t.after_id).name} – ${t.title}`, status: 'pending' });
}
function putTask(after_id, t) { const row = { id: uid(), after_id, owner: null, due_on: null, amount: null, remind_weeks: 3, stage: null, note: null, position: 1, done: false, done_by: null, done_at: null, released_on: null, smart: null, smart_req: null, smart_note: null, ...t }; afterTasks.push(row); afterRemind(row); return { ...row }; }
export async function moveToAfter(c) {
  const id = uid(); after.push({ id, board_client_id: c.board_id, name: c.name, bank: c.bank, executed_on: c.executed_on, notes: null, closed: false, created_at: new Date().toISOString() });
  c.tasks.forEach((t, i) => putTask(id, { ...t, position: i + 1 }));
  if (c.board_id) Object.assign(clients.find((x) => x.id === c.board_id), { archived: true });
  return id;
}
export async function undoAfter(id) { const i = after.findIndex((c) => c.id === id); clients.find((x) => x.id === after[i].board_client_id).archived = false; after.splice(i, 1); for (let n = afterTasks.length; n--;) if (afterTasks[n].after_id === id) afterTasks.splice(n, 1); }
export async function updateAfter(id, p) { return patch(after, 'after_clients', id, p); }
export async function addAfterTask({ after_id, ...t }) { return putTask(after_id, t); }
export async function updateAfterTask(id, p) { const t = afterTasks.find((x) => x.id === id); Object.assign(t, p, 'done' in p ? { done_by: p.done ? me.display_name : null, done_at: p.done ? new Date().toISOString() : null } : {}); afterRemind(t); return patch(afterTasks, 'after_tasks', id, {}); }
export async function deleteAfterTask(id) { afterTasks.splice(afterTasks.findIndex((t) => t.id === id), 1); emit('after_tasks', 'DELETE', { id }); }
const R = (amount, days, stage = 'start') => ({ kind: 'release', title: 'שחרור נוסף', owner: 'רפאל', amount, due_on: days === null ? null : dayOff(days), stage });
const seedAfter = (name, bank, days, tasks) => moveToAfter({ board_id: null, name, bank, executed_on: dayOff(-days), tasks });
seedAfter('משפחת אלמוג', 'מזרחי טפחות', 12, [R(240000, 16, 'docs'), { kind: 'fee', title: 'תשלום שכר טרחה', owner: 'אבינתן', amount: 3500 }]);
seedAfter('משפחת ארז', 'לאומי', 3, [R(163000, 130), { kind: 'notes', title: 'הזמנת שטרות', owner: 'רפאל', stage: 'order' }]);
seedAfter('משפחת דקל', 'דיסקונט', 30, [R(410000, null)]);
seedAfter('משפחת ברוש', 'הפועלים', 20, [{ kind: 'clean', title: 'נסח נקי ממשכנתא', owner: 'עו״ד', due_on: dayOff(9) }]);
seedAfter('משפחת תומר', 'לאומי', 45, [{ kind: 'notes', title: 'הזמנת שטרות', owner: 'רפאל', stage: 'ordered' }, { kind: 'registration', title: 'רישום משכנתא', owner: 'עו״ד' }]);

// בהדגמה, בקשת העדכון לסמארט "מתבצעת" בקריאה הבאה
const smartAsked = [];
export async function controlCall(fn, args = []) {
  const d = await demoCall(fn, args);
  if (fn === 'addTask' && /^עדכון תשלום בסמארט/.test(args[0])) { const id = `s${smartAsked.length + 1}`; smartAsked.push({ id, status: 'בוצע', note: '' }); return id; }
  return fn === 'getData' ? { ...d, requests: [...d.requests, ...smartAsked] } : d;
}
